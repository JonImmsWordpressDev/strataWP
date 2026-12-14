// packages/sync/src/database/__tests__/restore-atomic.test.ts
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DatabaseRestorer } from '../restore.js'

vi.mock('mysql2/promise', () => ({
  default: { createConnection: vi.fn() },
  createConnection: vi.fn(),
}))

const config = { host: 'db', port: 3306, user: 'u', password: 'p', database: 'wp' }

const dump = [
  'SET NAMES utf8mb4;',
  'SET FOREIGN_KEY_CHECKS = 0;',
  '-- Table: wp_options',
  'DROP TABLE IF EXISTS `wp_options`;',
  'CREATE TABLE `wp_options` (`option_id` bigint NOT NULL);',
  'INSERT INTO `wp_options` (`option_id`) VALUES (1);',
  '-- Table: wp_new_table',
  'DROP TABLE IF EXISTS `wp_new_table`;',
  'CREATE TABLE `wp_new_table` (`id` int);',
  'SET FOREIGN_KEY_CHECKS = 1;',
].join('\n')

/** A fake mysql2 connection: records every query, knows which tables exist, can fail on demand. */
async function fakeConnection(existingTables: string[], failOn?: RegExp) {
  const queries: string[] = []
  const connection = {
    query: vi.fn(async (sql: string) => {
      queries.push(sql)
      if (failOn?.test(sql)) throw new Error(`boom: ${sql.slice(0, 40)}`)
      if (/^SHOW TABLES/i.test(sql)) {
        return [existingTables.map((t) => ({ Tables_in_wp: t }))]
      }
      return [[]]
    }),
    end: vi.fn(),
  }
  const mysql = await import('mysql2/promise')
  vi.mocked(mysql.default.createConnection).mockResolvedValue(connection as never)
  return { connection, queries }
}

/** Queries that name a live table outside the final swap and cleanup. */
function touchesLive(queries: string[], table: string): string[] {
  return queries.filter((q) => q.includes(`\`${table}\``) && !/^RENAME TABLE/i.test(q))
}

describe('DatabaseRestorer atomic restore', () => {
  beforeEach(() => vi.clearAllMocks())

  it('loads into staging tables, then swaps them in with one RENAME TABLE', async () => {
    const { queries, connection } = await fakeConnection(['wp_options', 'wp_posts'])

    const result = await new DatabaseRestorer(config).restoreFromSQL(dump, { atomic: true })

    // Nothing but the swap touches the live tables
    expect(touchesLive(queries, 'wp_options')).toEqual([])
    expect(touchesLive(queries, 'wp_new_table')).toEqual([])

    const renames = queries.filter((q) => /^RENAME TABLE/i.test(q))
    expect(renames).toHaveLength(1)
    // Existing table: live -> retired, staging -> live. New table: staging -> live only.
    expect(renames[0]).toMatch(
      /`wp_options` TO `stratawp_old_[^`]+`, `stratawp_new_[^`]+` TO `wp_options`/
    )
    expect(renames[0]).toMatch(/`stratawp_new_[^`]+` TO `wp_new_table`/)
    expect(renames[0]).not.toMatch(/`wp_new_table` TO `stratawp_old_/)
    // Tables not in the dump are left alone
    expect(queries.join('\n')).not.toContain('wp_posts`')

    // The retired copies are dropped after the swap
    const rename = queries.indexOf(renames[0])
    const drops = queries.slice(rename + 1)
    expect(drops).toEqual([expect.stringMatching(/^DROP TABLE IF EXISTS `stratawp_old_/)])
    expect(result.leftoverTables).toEqual([])
    expect(connection.end).toHaveBeenCalled()
  })

  it('leaves the live tables untouched and drops staging tables when loading fails', async () => {
    const { queries, connection } = await fakeConnection(['wp_options'], /^INSERT INTO/)

    await expect(
      new DatabaseRestorer(config).restoreFromSQL(dump, { atomic: true })
    ).rejects.toThrow(/boom/)

    expect(queries.some((q) => /^RENAME TABLE/i.test(q))).toBe(false)
    expect(touchesLive(queries, 'wp_options')).toEqual([])

    const staging = [...new Set(queries.join('\n').match(/stratawp_new_[a-z0-9_]+/g))]
    expect(staging.length).toBeGreaterThan(0)
    for (const table of staging) {
      expect(queries).toContain(`DROP TABLE IF EXISTS \`${table}\``)
    }
    expect(connection.end).toHaveBeenCalled()
  })

  it('reports retired tables it could not drop instead of failing a completed swap', async () => {
    const { queries } = await fakeConnection(['wp_options'], /^DROP TABLE IF EXISTS `stratawp_old_/)

    const result = await new DatabaseRestorer(config).restoreFromSQL(dump, { atomic: true })

    expect(queries.some((q) => /^RENAME TABLE/i.test(q))).toBe(true)
    expect(result.leftoverTables).toEqual([expect.stringMatching(/^stratawp_old_/)])
  })

  it('refuses SQL it cannot stage before writing anything', async () => {
    const { queries } = await fakeConnection([])

    await expect(
      new DatabaseRestorer(config).restoreFromSQL(
        'CREATE TABLE `a` (id int);\nUPDATE `wp_options` SET option_value = 1;',
        { atomic: true }
      )
    ).rejects.toThrow(/atomic restore/i)
    expect(queries).toEqual([])
  })

  it('stages unquoted names and INSERT IGNORE, and skips LOCK TABLES', async () => {
    const { queries } = await fakeConnection([])

    await new DatabaseRestorer(config).restoreFromSQL(
      [
        'DROP TABLE IF EXISTS wp_test;',
        'CREATE TABLE wp_test (id INT);',
        'LOCK TABLES `wp_test` WRITE;',
        'INSERT IGNORE INTO wp_test VALUES (1);',
        'UNLOCK TABLES;',
      ].join('\n'),
      { atomic: true }
    )

    expect(queries.some((q) => /LOCK TABLES/i.test(q))).toBe(false)
    expect(queries.filter((q) => /wp_test(?![`\w])/.test(q) && !/^RENAME/i.test(q))).toEqual([])
    expect(queries).toContainEqual(expect.stringMatching(/^INSERT IGNORE INTO `stratawp_new_/))
  })

  it('handles mysqldump output (wp db export) without touching live tables', async () => {
    const { queries } = await fakeConnection(['wp_posts'])

    await new DatabaseRestorer(config).restoreFromSQL(
      [
        '/*!40101 SET @OLD_CHARACTER_SET_CLIENT=@@CHARACTER_SET_CLIENT */;',
        'DROP TABLE IF EXISTS `wp_posts`;',
        '/*!40101 SET @saved_cs_client     = @@character_set_client */;',
        'CREATE TABLE `wp_posts` (`ID` bigint NOT NULL);',
        'LOCK TABLES `wp_posts` WRITE;',
        '/*!40000 ALTER TABLE `wp_posts` DISABLE KEYS */;',
        'INSERT INTO `wp_posts` VALUES (1),(2);',
        '/*!40000 ALTER TABLE `wp_posts` ENABLE KEYS */;',
        'UNLOCK TABLES;',
      ].join('\n'),
      { atomic: true }
    )

    expect(touchesLive(queries, 'wp_posts')).toEqual([])
    expect(queries).toContainEqual(
      expect.stringMatching(/^\/\*!40101 SET @OLD_CHARACTER_SET_CLIENT/)
    )
    expect(queries.filter((q) => /^RENAME TABLE/i.test(q))).toHaveLength(1)
  })

  it('refuses versioned statements other than SET, such as triggers', async () => {
    const { queries } = await fakeConnection([])

    await expect(
      new DatabaseRestorer(config).restoreFromSQL(
        'CREATE TABLE `a` (id int);\n/*!50003 CREATE*/ /*!50003 TRIGGER t BEFORE INSERT ON `a` FOR EACH ROW SET @x = 1 */;',
        { atomic: true }
      )
    ).rejects.toThrow(/atomic restore/i)
    expect(queries).toEqual([])
  })

  it('runs statements as before when atomic is not set', async () => {
    const { queries } = await fakeConnection([])

    await new DatabaseRestorer(config).restoreFromSQL('DROP TABLE IF EXISTS `wp_x`;')

    expect(queries).toEqual(['DROP TABLE IF EXISTS `wp_x`'])
  })
})
