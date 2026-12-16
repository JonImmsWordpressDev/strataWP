// packages/sync/src/database/restore.ts
import mysql from 'mysql2/promise'
import { randomBytes } from 'node:crypto'
import type { DatabaseConfig, RestoreOptions, RestoreResult } from '../types.js'
import { UrlReplacer } from './url-replace.js'
import { connectionOptions } from './connection.js'

const NAME = '(`(?:[^`]|``)+`|[A-Za-z0-9_$]+)'
/** Statements that name a table to stage: prefix in group 1, table name in group 2. */
const TABLE_STATEMENTS = [
  new RegExp(`^(DROP\\s+TABLE\\s+(?:IF\\s+EXISTS\\s+)?)${NAME}`, 'i'),
  new RegExp(`^(CREATE\\s+TABLE\\s+(?:IF\\s+NOT\\s+EXISTS\\s+)?)${NAME}`, 'i'),
  new RegExp(`^(ALTER\\s+TABLE\\s+)${NAME}`, 'i'),
  new RegExp(`^(INSERT\\s+(?:IGNORE\\s+)?INTO\\s+)${NAME}`, 'i'),
]
/** Statements an atomic restore runs unchanged: session settings, plain or mysqldump-versioned. */
const PASSTHROUGH = /^(SET\s|\/\*!\d*\s*SET\s)/i
/**
 * Statements an atomic restore drops: table locks, and mysqldump's versioned
 * DISABLE/ENABLE KEYS hints. Both name live tables and only affect speed.
 */
const SKIPPED =
  /^((LOCK|UNLOCK)\s+TABLES\b|\/\*!\d*\s*ALTER\s+TABLE\s+\S+\s+(DISABLE|ENABLE)\s+KEYS\s*\*\/$)/i

export const quoteIdentifier = (name: string) => `\`${name.replace(/`/g, '``')}\``
const quote = quoteIdentifier
const unquote = (name: string) =>
  name.startsWith('`') ? name.slice(1, -1).replace(/``/g, '`') : name

export interface AtomicPlan {
  /** The statements to run, each table renamed to its staging copy */
  plan: string[]
  /** live table -> staging table */
  staging: Map<string, string>
}

/**
 * Rewrite a table dump so every table loads into a staging copy. Throws, before
 * anything is written, on any statement that cannot be staged.
 */
export function planAtomicRestore(statements: string[], tag: string): AtomicPlan {
  const staging = new Map<string, string>()
  const stage = (table: string) => {
    let name = staging.get(table)
    if (!name) {
      name = `stratawp_new_${staging.size}_${tag}`
      staging.set(table, name)
    }
    return name
  }

  const plan: string[] = []
  for (const statement of statements) {
    if (SKIPPED.test(statement)) continue
    if (PASSTHROUGH.test(statement)) {
      plan.push(statement)
      continue
    }
    const pattern = TABLE_STATEMENTS.find((p) => p.test(statement))
    if (!pattern) {
      throw new Error(
        'Atomic restore only accepts table dumps (DROP/CREATE/ALTER TABLE, INSERT, SET). ' +
          `Refusing before writing anything: ${statement.slice(0, 80)}`
      )
    }
    plan.push(
      statement.replace(
        pattern,
        (_match, prefix: string, name: string) => prefix + quote(stage(unquote(name)))
      )
    )
  }
  return { plan, staging }
}

/**
 * The single RENAME TABLE that swaps the staging copies in (null when there is
 * nothing to swap), and the retired copies of the live tables it replaces.
 */
export function swapStatement(
  staging: Map<string, string>,
  existing: Set<string>,
  tag: string
): { rename: string | null; retired: string[] } {
  const pairs: string[] = []
  const retired: string[] = []
  for (const [live, staged] of staging) {
    if (existing.has(live)) {
      const old = `stratawp_old_${retired.length}_${tag}`
      pairs.push(`${quote(live)} TO ${quote(old)}`)
      retired.push(old)
    }
    pairs.push(`${quote(staged)} TO ${quote(live)}`)
  }
  return { rename: pairs.length > 0 ? `RENAME TABLE ${pairs.join(', ')}` : null, retired }
}

/** Where createBackup writes a backup, relative to the project. */
export function backupFilePath(label?: string, now: Date = new Date()): string {
  const timestamp = now.toISOString().replace(/[:.]/g, '-')
  const prefix = label ? `${label.replace(/[^A-Za-z0-9_-]/g, '-')}-` : ''
  return `.stratawp-snapshots/backup-${prefix}${timestamp}.sql.gz`
}

export class DatabaseRestorer {
  private config: DatabaseConfig

  constructor(config: DatabaseConfig) {
    this.config = config
  }

  private async getConnection() {
    // Each statement is sent on its own, so multipleStatements stays off.
    return mysql.createConnection(connectionOptions(this.config))
  }

  async restoreFromSQL(sql: string, options: RestoreOptions = {}): Promise<RestoreResult> {
    let processedSQL = sql

    // Apply URL replacements if provided
    if (options.urlReplacements && options.urlReplacements.length > 0) {
      const replacer = new UrlReplacer(options.urlReplacements)
      processedSQL = replacer.replaceInSQL(sql)
    }

    if (options.dryRun) {
      console.log('Dry run - SQL to execute:')
      console.log(processedSQL.slice(0, 1000) + '...')
      return { statements: 0, leftoverTables: [] }
    }

    const statements = splitSqlStatements(processedSQL)
    if (options.atomic) {
      return this.restoreAtomically(statements)
    }

    const connection = await this.getConnection()
    try {
      for (const statement of statements) {
        if (statement.trim()) {
          await connection.query(statement)
        }
      }
      return { statements: statements.length, leftoverTables: [] }
    } finally {
      await connection.end()
    }
  }

  /**
   * Load every table into a staging copy, then swap them in with a single
   * RENAME TABLE, which MySQL applies atomically. DDL commits implicitly in
   * MySQL, so a transaction cannot protect a DROP/CREATE restore; staging can.
   */
  private async restoreAtomically(statements: string[]): Promise<RestoreResult> {
    const tag = randomBytes(3).toString('hex')
    // Rewrite everything before touching the database, so SQL that cannot be
    // staged is refused with nothing written.
    const { plan, staging } = planAtomicRestore(statements, tag)

    const connection = await this.getConnection()
    try {
      try {
        for (const statement of plan) {
          await connection.query(statement)
        }

        const [rows] = await connection.query('SHOW TABLES')
        const existing = new Set(
          (rows as Record<string, string>[]).map((row) => Object.values(row)[0])
        )

        const { rename, retired } = swapStatement(staging, existing, tag)
        if (rename) {
          await connection.query(rename)
        }

        // The swap is done: failing to drop a retired copy must not report the restore as failed.
        const leftoverTables: string[] = []
        for (const old of retired) {
          try {
            await connection.query(`DROP TABLE IF EXISTS ${quote(old)}`)
          } catch {
            leftoverTables.push(old)
          }
        }
        return { statements: plan.length, leftoverTables }
      } catch (error) {
        // Before the swap: remove the staging copies. The live tables were never touched.
        for (const staged of staging.values()) {
          await connection.query(`DROP TABLE IF EXISTS ${quote(staged)}`).catch(() => {})
        }
        throw error
      }
    } finally {
      await connection.end()
    }
  }

  async restoreFromFile(filepath: string, options: RestoreOptions = {}): Promise<RestoreResult> {
    const fs = await import('fs/promises')
    const zlib = await import('zlib')
    const { promisify } = await import('util')
    const gunzip = promisify(zlib.gunzip)

    let content: string

    if (filepath.endsWith('.gz')) {
      const compressed = await fs.readFile(filepath)
      const decompressed = await gunzip(compressed)
      content = decompressed.toString('utf8')
    } else {
      content = await fs.readFile(filepath, 'utf8')
    }

    return this.restoreFromSQL(content, options)
  }

  /**
   * Backup current database before restore
   */
  async createBackup(label?: string): Promise<string> {
    const { DatabaseDumper } = await import('./dump.js')
    const dumper = new DatabaseDumper(this.config)

    const backupPath = backupFilePath(label)

    const fs = await import('fs/promises')
    await fs.mkdir('.stratawp-snapshots', { recursive: true })

    await dumper.dumpToFile(backupPath, { compress: true })
    return backupPath
  }
}

/**
 * Split SQL into statements on `;` outside strings, quoted identifiers and
 * comments. Comments are dropped, except mysqldump's versioned comments and
 * optimizer hints, which are kept whole. One of those holding a `;` is refused:
 * MySQL would run what follows the `;` as a statement of its own.
 */
export function splitSqlStatements(sql: string): string[] {
  const statements: string[] = []
  let current = ''
  let inString = false
  let stringChar = ''
  let i = 0

  while (i < sql.length) {
    const char = sql[i]

    if (!inString) {
      // Not in a string - look for comments, string start or statement end
      if (char === '`') {
        // Quoted identifier: copy it whole so a #, -- or quote inside the name is not read as syntax
        const end = findIdentifierEnd(sql, i)
        current += sql.slice(i, end)
        i = end
        continue
      } else if (isLineCommentStart(sql, i)) {
        // -- or # comment: drop it up to the end of the line
        const newline = sql.indexOf('\n', i)
        i = newline === -1 ? sql.length : newline
        continue
      } else if (char === '/' && sql[i + 1] === '*') {
        const close = sql.indexOf('*/', i + 2)
        const end = close === -1 ? sql.length : close + 2
        // Keep /*! versioned comments and /*+ optimizer hints, mysqldump relies on them
        if (sql[i + 2] === '!' || sql[i + 2] === '+') {
          const comment = sql.slice(i, end)
          if (comment.includes(';')) {
            throw new Error(
              `Refusing SQL with a ; inside a versioned comment: ${comment.slice(0, 80)}`
            )
          }
          current += comment
        } else {
          current += ' '
        }
        i = end
        continue
      } else if (char === "'" || char === '"') {
        inString = true
        stringChar = char
        current += char
      } else if (char === ';') {
        if (current.trim()) {
          statements.push(current.trim())
        }
        current = ''
      } else {
        current += char
      }
    } else {
      // Inside a string
      if (char === stringChar) {
        // Check for doubled quote escape (MySQL convention)
        if (sql[i + 1] === stringChar) {
          // Doubled quote - part of string, not terminator
          current += char + sql[i + 1]
          i++ // Skip next quote
        } else {
          // End of string
          current += char
          inString = false
        }
      } else if (char === '\\' && i + 1 < sql.length) {
        // Backslash escapes the next character, whatever it is (\', \\, \n...)
        current += char + sql[i + 1]
        i++ // Skip escaped character
      } else {
        current += char
      }
    }
    i++
  }

  if (current.trim()) {
    statements.push(current.trim())
  }

  return statements.filter((s) => s.length > 0)
}

/** MySQL needs whitespace or a control character (or the end) after -- for it to start a comment */
function isLineCommentStart(sql: string, i: number): boolean {
  if (sql[i] === '#') return true
  if (sql[i] !== '-' || sql[i + 1] !== '-') return false
  const next = sql[i + 2]
  return next === undefined || next <= ' '
}

/** Index just past the backtick that closes the identifier opened at start (`` is an escaped backtick) */
function findIdentifierEnd(sql: string, start: number): number {
  let i = start + 1
  while (i < sql.length) {
    if (sql[i] === '`') {
      if (sql[i + 1] === '`') {
        i += 2
        continue
      }
      return i + 1
    }
    i++
  }
  return sql.length
}
