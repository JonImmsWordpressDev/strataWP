// packages/sync/src/database/__tests__/dump.test.ts
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { DatabaseDumper } from '../dump.js'
import type { DatabaseConfig } from '../../types.js'

// Mock mysql2
vi.mock('mysql2/promise', () => ({
  default: {
    createConnection: vi.fn(),
  },
  createConnection: vi.fn(),
}))

describe('DatabaseDumper', () => {
  const mockConfig: DatabaseConfig = {
    host: 'localhost',
    port: 3306,
    user: 'root',
    password: 'password',
    database: 'test_db',
  }

  describe('constructor', () => {
    it('should create instance with valid config', () => {
      const dumper = new DatabaseDumper(mockConfig)
      expect(dumper).toBeInstanceOf(DatabaseDumper)
    })
  })

  describe('getTables', () => {
    it('should return list of tables', async () => {
      const mysql = await import('mysql2/promise')
      const mockConnection = {
        query: vi
          .fn()
          .mockResolvedValue([
            [{ Tables_in_test_db: 'wp_posts' }, { Tables_in_test_db: 'wp_options' }],
          ]),
        end: vi.fn(),
      }
      vi.mocked(mysql.default.createConnection).mockResolvedValue(mockConnection as any)

      const dumper = new DatabaseDumper(mockConfig)
      const tables = await dumper.getTables()

      expect(tables).toEqual(['wp_posts', 'wp_options'])
      expect(mockConnection.end).toHaveBeenCalled()
    })
  })

  describe('generateDumpSQL', () => {
    it('should generate CREATE TABLE and INSERT statements', async () => {
      const mysql = await import('mysql2/promise')
      const mockConnection = {
        query: vi
          .fn()
          .mockResolvedValueOnce([[{ Tables_in_test_db: 'wp_options' }]]) // getTables
          .mockResolvedValueOnce([[{ 'Create Table': 'CREATE TABLE `wp_options` (id INT)' }]]) // SHOW CREATE
          .mockResolvedValueOnce([
            [{ option_id: 1, option_name: 'siteurl', option_value: 'http://example.com' }],
          ]), // SELECT *
        end: vi.fn(),
      }
      vi.mocked(mysql.default.createConnection).mockResolvedValue(mockConnection as any)

      const dumper = new DatabaseDumper(mockConfig)
      const sql = await dumper.generateDumpSQL({ tables: ['wp_options'] })

      expect(sql).toContain('CREATE TABLE')
      expect(sql).toContain('INSERT INTO')
    })

    it('should ask MySQL for date strings so DATETIME values dump as stored', async () => {
      const mysql = await import('mysql2/promise')
      const mockConnection = {
        query: vi.fn().mockImplementation((sql: string) => {
          if (sql.startsWith('SHOW CREATE')) {
            return Promise.resolve([[{ 'Create Table': 'CREATE TABLE `wp_posts` (ID INT)' }]])
          }
          // What mysql2 returns for DATETIME columns when dateStrings is on
          return Promise.resolve([
            [{ ID: 1, post_date: '2026-11-27 10:30:00', post_date_gmt: '0000-00-00 00:00:00' }],
          ])
        }),
        end: vi.fn(),
      }
      vi.mocked(mysql.default.createConnection).mockResolvedValue(mockConnection as any)

      const dumper = new DatabaseDumper(mockConfig)
      const sql = await dumper.generateDumpSQL({ tables: ['wp_posts'] })

      expect(mysql.default.createConnection).toHaveBeenCalledWith(
        expect.objectContaining({ dateStrings: true })
      )
      expect(sql).toContain(
        "INSERT INTO `wp_posts` (`ID`, `post_date`, `post_date_gmt`) VALUES (1, '2026-11-27 10:30:00', '0000-00-00 00:00:00');"
      )
    })

    it('should dump Buffer values (BINARY/BLOB columns) as exact hex literals', async () => {
      const mysql = await import('mysql2/promise')
      // IPv4-mapped 192.168.1.10 as Wordfence stores it in binary(16)
      const ip = Buffer.from([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0xff, 0xff, 0xc0, 0xa8, 0x01, 0x0a])
      const mockConnection = {
        query: vi.fn().mockImplementation((sql: string) => {
          if (sql.startsWith('SHOW CREATE')) {
            return Promise.resolve([[{ 'Create Table': 'CREATE TABLE `wp_wfhits` (id INT)' }]])
          }
          return Promise.resolve([[{ id: 1, IP: ip, data: Buffer.alloc(0) }]])
        }),
        end: vi.fn(),
      }
      vi.mocked(mysql.default.createConnection).mockResolvedValue(mockConnection as any)

      const dumper = new DatabaseDumper(mockConfig)
      const sql = await dumper.generateDumpSQL({ tables: ['wp_wfhits'] })

      expect(sql).toContain(
        "INSERT INTO `wp_wfhits` (`id`, `IP`, `data`) VALUES (1, X'00000000000000000000ffffc0a8010a', '');"
      )
    })
  })
})
