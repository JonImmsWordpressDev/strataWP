// packages/sync/src/database/restore.ts
import mysql from 'mysql2/promise'
import type { DatabaseConfig, RestoreOptions } from '../types.js'
import { UrlReplacer } from './url-replace.js'

export class DatabaseRestorer {
  private config: DatabaseConfig

  constructor(config: DatabaseConfig) {
    this.config = config
  }

  private async getConnection() {
    return mysql.createConnection({
      host: this.config.host,
      port: this.config.port || 3306,
      user: this.config.user,
      password: this.config.password,
      database: this.config.database,
      multipleStatements: true,
    })
  }

  async restoreFromSQL(sql: string, options: RestoreOptions = {}): Promise<void> {
    let processedSQL = sql

    // Apply URL replacements if provided
    if (options.urlReplacements && options.urlReplacements.length > 0) {
      const replacer = new UrlReplacer(options.urlReplacements)
      processedSQL = replacer.replaceInSQL(sql)
    }

    if (options.dryRun) {
      console.log('Dry run - SQL to execute:')
      console.log(processedSQL.slice(0, 1000) + '...')
      return
    }

    const connection = await this.getConnection()
    try {
      // Split into statements and execute
      const statements = this.splitStatements(processedSQL)

      for (const statement of statements) {
        if (statement.trim()) {
          await connection.query(statement)
        }
      }
    } finally {
      await connection.end()
    }
  }

  async restoreFromFile(filepath: string, options: RestoreOptions = {}): Promise<void> {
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

    await this.restoreFromSQL(content, options)
  }

  private splitStatements(sql: string): string[] {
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
          const end = this.findIdentifierEnd(sql, i)
          current += sql.slice(i, end)
          i = end
          continue
        } else if (this.isLineCommentStart(sql, i)) {
          // -- or # comment: drop it up to the end of the line
          const newline = sql.indexOf('\n', i)
          i = newline === -1 ? sql.length : newline
          continue
        } else if (char === '/' && sql[i + 1] === '*') {
          const close = sql.indexOf('*/', i + 2)
          const end = close === -1 ? sql.length : close + 2
          // Keep /*! versioned comments and /*+ optimizer hints, mysqldump relies on them
          if (sql[i + 2] === '!' || sql[i + 2] === '+') {
            current += sql.slice(i, end)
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
  private isLineCommentStart(sql: string, i: number): boolean {
    if (sql[i] === '#') return true
    if (sql[i] !== '-' || sql[i + 1] !== '-') return false
    const next = sql[i + 2]
    return next === undefined || next <= ' '
  }

  /** Index just past the backtick that closes the identifier opened at start (`` is an escaped backtick) */
  private findIdentifierEnd(sql: string, start: number): number {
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

  /**
   * Backup current database before restore
   */
  async createBackup(): Promise<string> {
    const { DatabaseDumper } = await import('./dump.js')
    const dumper = new DatabaseDumper(this.config)

    const timestamp = new Date().toISOString().replace(/[:.]/g, '-')
    const backupPath = `.stratawp-snapshots/backup-${timestamp}.sql.gz`

    const fs = await import('fs/promises')
    await fs.mkdir('.stratawp-snapshots', { recursive: true })

    await dumper.dumpToFile(backupPath, { compress: true })
    return backupPath
  }
}
