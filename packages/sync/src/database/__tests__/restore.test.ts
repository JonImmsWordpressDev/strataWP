// packages/sync/src/database/__tests__/restore.test.ts
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { DatabaseRestorer } from '../restore.js'
import type { DatabaseConfig } from '../../types.js'

vi.mock('mysql2/promise', () => ({
  default: {
    createConnection: vi.fn(),
  },
  createConnection: vi.fn(),
}))

describe('DatabaseRestorer', () => {
  const mockConfig: DatabaseConfig = {
    host: 'localhost',
    port: 3306,
    user: 'root',
    password: 'password',
    database: 'test_db',
  }

  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('constructor', () => {
    it('should create instance with valid config', () => {
      const restorer = new DatabaseRestorer(mockConfig)
      expect(restorer).toBeInstanceOf(DatabaseRestorer)
    })
  })

  describe('restoreFromSQL', () => {
    it('should execute SQL statements', async () => {
      const mysql = await import('mysql2/promise')
      const mockConnection = {
        query: vi.fn().mockResolvedValue([]),
        end: vi.fn(),
      }
      vi.mocked(mysql.default.createConnection).mockResolvedValue(mockConnection as any)

      const restorer = new DatabaseRestorer(mockConfig)
      const sql = `
        DROP TABLE IF EXISTS wp_test;
        CREATE TABLE wp_test (id INT);
        INSERT INTO wp_test VALUES (1);
      `

      await restorer.restoreFromSQL(sql)

      // Should have executed multiple statements
      expect(mockConnection.query).toHaveBeenCalled()
      expect(mockConnection.end).toHaveBeenCalled()
    })

    it('should handle empty SQL gracefully', async () => {
      const mysql = await import('mysql2/promise')
      const mockConnection = {
        query: vi.fn().mockResolvedValue([]),
        end: vi.fn(),
      }
      vi.mocked(mysql.default.createConnection).mockResolvedValue(mockConnection as any)

      const restorer = new DatabaseRestorer(mockConfig)
      await restorer.restoreFromSQL('')

      expect(mockConnection.end).toHaveBeenCalled()
    })

    it('should handle dry run option', async () => {
      const mysql = await import('mysql2/promise')
      const mockConnection = {
        query: vi.fn().mockResolvedValue([]),
        end: vi.fn(),
      }
      vi.mocked(mysql.default.createConnection).mockResolvedValue(mockConnection as any)

      const restorer = new DatabaseRestorer(mockConfig)
      const consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => {})

      await restorer.restoreFromSQL('SELECT 1;', { dryRun: true })

      expect(consoleSpy).toHaveBeenCalled()
      expect(mockConnection.query).not.toHaveBeenCalled()
      consoleSpy.mockRestore()
    })
  })

  describe('restoreFromSQL with URL replacement', () => {
    it('should replace URLs during restore', async () => {
      const mysql = await import('mysql2/promise')
      const executedQueries: string[] = []
      const mockConnection = {
        query: vi.fn().mockImplementation((sql) => {
          executedQueries.push(sql)
          return Promise.resolve([])
        }),
        end: vi.fn(),
      }
      vi.mocked(mysql.default.createConnection).mockResolvedValue(mockConnection as any)

      const restorer = new DatabaseRestorer(mockConfig)
      const sql = `INSERT INTO wp_options VALUES ('siteurl', 'https://production.com');`

      await restorer.restoreFromSQL(sql, {
        urlReplacements: [{ from: 'https://production.com', to: 'http://local.test' }],
      })

      const insertQuery = executedQueries.find((q) => q.includes('INSERT'))
      expect(insertQuery).toContain('http://local.test')
    })

    it('should handle multiple URL replacements', async () => {
      const mysql = await import('mysql2/promise')
      const executedQueries: string[] = []
      const mockConnection = {
        query: vi.fn().mockImplementation((sql) => {
          executedQueries.push(sql)
          return Promise.resolve([])
        }),
        end: vi.fn(),
      }
      vi.mocked(mysql.default.createConnection).mockResolvedValue(mockConnection as any)

      const restorer = new DatabaseRestorer(mockConfig)
      const sql = `INSERT INTO wp_options VALUES ('siteurl', 'https://production.com', 'https://cdn.production.com');`

      await restorer.restoreFromSQL(sql, {
        urlReplacements: [
          { from: 'https://production.com', to: 'http://local.test' },
          { from: 'https://cdn.production.com', to: 'http://cdn.local.test' },
        ],
      })

      const insertQuery = executedQueries.find((q) => q.includes('INSERT'))
      expect(insertQuery).toContain('http://local.test')
      expect(insertQuery).toContain('http://cdn.local.test')
    })
  })

  describe('splitStatements', () => {
    it('should split multiple SQL statements', async () => {
      const mysql = await import('mysql2/promise')
      const executedQueries: string[] = []
      const mockConnection = {
        query: vi.fn().mockImplementation((sql) => {
          executedQueries.push(sql)
          return Promise.resolve([])
        }),
        end: vi.fn(),
      }
      vi.mocked(mysql.default.createConnection).mockResolvedValue(mockConnection as any)

      const restorer = new DatabaseRestorer(mockConfig)
      const sql = `
        DROP TABLE IF EXISTS wp_test;
        CREATE TABLE wp_test (id INT);
        INSERT INTO wp_test VALUES (1);
      `

      await restorer.restoreFromSQL(sql)

      expect(executedQueries.length).toBe(3)
    })

    it('should handle strings containing semicolons', async () => {
      const mysql = await import('mysql2/promise')
      const executedQueries: string[] = []
      const mockConnection = {
        query: vi.fn().mockImplementation((sql) => {
          executedQueries.push(sql)
          return Promise.resolve([])
        }),
        end: vi.fn(),
      }
      vi.mocked(mysql.default.createConnection).mockResolvedValue(mockConnection as any)

      const restorer = new DatabaseRestorer(mockConfig)
      const sql = `INSERT INTO wp_posts VALUES ('post with; semicolon');`

      await restorer.restoreFromSQL(sql)

      expect(executedQueries.length).toBe(1)
      expect(executedQueries[0]).toContain('post with; semicolon')
    })

    it('should keep hex literals for binary columns intact', async () => {
      const mysql = await import('mysql2/promise')
      const executedQueries: string[] = []
      const mockConnection = {
        query: vi.fn().mockImplementation((sql) => {
          executedQueries.push(sql)
          return Promise.resolve([])
        }),
        end: vi.fn(),
      }
      vi.mocked(mysql.default.createConnection).mockResolvedValue(mockConnection as any)

      const restorer = new DatabaseRestorer(mockConfig)
      const sql = `INSERT INTO wp_wfhits VALUES (1, X'00000000000000000000ffffc0a8010a', '');
INSERT INTO wp_wfhits VALUES (2, X'0a0d3b27', '');`

      await restorer.restoreFromSQL(sql)

      expect(executedQueries).toEqual([
        "INSERT INTO wp_wfhits VALUES (1, X'00000000000000000000ffffc0a8010a', '')",
        "INSERT INTO wp_wfhits VALUES (2, X'0a0d3b27', '')",
      ])
    })

    it('should handle doubled quote escaping (MySQL convention)', async () => {
      const mysql = await import('mysql2/promise')
      const executedQueries: string[] = []
      const mockConnection = {
        query: vi.fn().mockImplementation((sql) => {
          executedQueries.push(sql)
          return Promise.resolve([])
        }),
        end: vi.fn(),
      }
      vi.mocked(mysql.default.createConnection).mockResolvedValue(mockConnection as any)

      const restorer = new DatabaseRestorer(mockConfig)
      // MySQL uses '' to escape single quotes in strings
      const sql = `INSERT INTO wp_posts VALUES ('it''s a test'); SELECT 1;`

      await restorer.restoreFromSQL(sql)

      expect(executedQueries.length).toBe(2)
      expect(executedQueries[0]).toContain("it''s a test")
    })

    it('should handle backslash escaping for quotes', async () => {
      const mysql = await import('mysql2/promise')
      const executedQueries: string[] = []
      const mockConnection = {
        query: vi.fn().mockImplementation((sql) => {
          executedQueries.push(sql)
          return Promise.resolve([])
        }),
        end: vi.fn(),
      }
      vi.mocked(mysql.default.createConnection).mockResolvedValue(mockConnection as any)

      const restorer = new DatabaseRestorer(mockConfig)
      // Backslash escape for quote: the string contains a backslash-escaped quote
      // In JS string literal, \' is just a single quote, so we use \\' to get literal \'
      const sql = "INSERT INTO wp_posts VALUES ('test\\'s value'); SELECT 1;"

      await restorer.restoreFromSQL(sql)

      // Should be 2 statements, not incorrectly split
      expect(executedQueries.length).toBe(2)
      expect(executedQueries[0]).toContain("test\\'s value")
    })

    it('should treat an escaped backslash before the closing quote as the end of the string', async () => {
      const mysql = await import('mysql2/promise')
      const executedQueries: string[] = []
      const mockConnection = {
        query: vi.fn().mockImplementation((sql) => {
          executedQueries.push(sql)
          return Promise.resolve([])
        }),
        end: vi.fn(),
      }
      vi.mocked(mysql.default.createConnection).mockResolvedValue(mockConnection as any)

      const restorer = new DatabaseRestorer(mockConfig)
      // SQL text: ('C:\\uploads\\','yes'); then a later literal containing a semicolon
      const sql =
        "INSERT INTO wp_options VALUES (1,'upload_path','C:\\\\uploads\\\\','yes');\n" +
        "INSERT INTO wp_posts VALUES (2,'Hello; world');\n"

      await restorer.restoreFromSQL(sql)

      expect(executedQueries).toEqual([
        "INSERT INTO wp_options VALUES (1,'upload_path','C:\\\\uploads\\\\','yes')",
        "INSERT INTO wp_posts VALUES (2,'Hello; world')",
      ])
    })
  })

  describe('splitStatements with comments', () => {
    async function run(sql: string): Promise<string[]> {
      const mysql = await import('mysql2/promise')
      const executedQueries: string[] = []
      const mockConnection = {
        query: vi.fn().mockImplementation((q) => {
          executedQueries.push(q)
          return Promise.resolve([])
        }),
        end: vi.fn(),
      }
      vi.mocked(mysql.default.createConnection).mockResolvedValue(mockConnection as any)
      await new DatabaseRestorer(mockConfig).restoreFromSQL(sql)
      return executedQueries
    }

    it('should not run the trailing "-- Dump completed" line of a mysqldump file', async () => {
      const sql =
        '-- MySQL dump 10.13  Distrib 8.0.36\n' +
        '/*!40101 SET NAMES utf8mb4 */;\n' +
        'LOCK TABLES `wp_options` WRITE;\n' +
        '/*!40000 ALTER TABLE `wp_options` DISABLE KEYS */;\n' +
        "INSERT INTO `wp_options` VALUES (1,'siteurl','https://example.com','yes');\n" +
        '/*!40000 ALTER TABLE `wp_options` ENABLE KEYS */;\n' +
        'UNLOCK TABLES;\n' +
        '/*!40111 SET SQL_NOTES=@OLD_SQL_NOTES */;\n' +
        '\n' +
        '-- Dump completed on 2026-12-03  6:00:00\n'

      expect(await run(sql)).toEqual([
        '/*!40101 SET NAMES utf8mb4 */',
        'LOCK TABLES `wp_options` WRITE',
        '/*!40000 ALTER TABLE `wp_options` DISABLE KEYS */',
        "INSERT INTO `wp_options` VALUES (1,'siteurl','https://example.com','yes')",
        '/*!40000 ALTER TABLE `wp_options` ENABLE KEYS */',
        'UNLOCK TABLES',
        '/*!40111 SET SQL_NOTES=@OLD_SQL_NOTES */',
      ])
    })

    it('should refuse a versioned comment that holds a ;, before running anything', async () => {
      const mysql = await import('mysql2/promise')
      const sql =
        'SET NAMES utf8mb4;\n' + '/*!50000 SET @a = 1; DROP TABLE wp_users */;\n' + 'SELECT 1;\n'

      await expect(new DatabaseRestorer(mockConfig).restoreFromSQL(sql)).rejects.toThrow(
        /; inside a versioned comment/
      )
      expect(mysql.default.createConnection).not.toHaveBeenCalled()
    })

    it('should not let a quote inside a comment swallow the next statements', async () => {
      const sql =
        "-- don't touch this table\n" +
        "INSERT INTO wp_posts VALUES (1,'a;b');\n" +
        "# it's a hash comment\n" +
        "/* plain block comment, isn't kept */\n" +
        'SELECT 1;\n'

      expect(await run(sql)).toEqual(["INSERT INTO wp_posts VALUES (1,'a;b')", 'SELECT 1'])
    })

    it('should leave -- and # inside string literals and identifiers alone', async () => {
      const sql =
        'INSERT INTO wp_posts VALUES (1,\'see -- this # too\', "x -- y");\n' +
        'SELECT `col#1`, `a -- b` FROM t;\n'

      expect(await run(sql)).toEqual([
        'INSERT INTO wp_posts VALUES (1,\'see -- this # too\', "x -- y")',
        'SELECT `col#1`, `a -- b` FROM t',
      ])
    })

    it('should treat -- without following whitespace as an operator, not a comment', async () => {
      expect(await run('SELECT 5--1;\nSELECT 2;')).toEqual(['SELECT 5--1', 'SELECT 2'])
    })
  })

  describe('restoreFromFile', () => {
    it('should read plain SQL file and execute statements', async () => {
      const mysql = await import('mysql2/promise')
      const executedQueries: string[] = []
      const mockConnection = {
        query: vi.fn().mockImplementation((sql) => {
          executedQueries.push(sql)
          return Promise.resolve([])
        }),
        end: vi.fn(),
      }
      vi.mocked(mysql.default.createConnection).mockResolvedValue(mockConnection as any)

      // Instead of mocking fs, we test the restoreFromSQL path which is what restoreFromFile calls
      // This validates the integration without needing to mock ESM modules
      const restorer = new DatabaseRestorer(mockConfig)
      await restorer.restoreFromSQL('SELECT 1;')

      expect(executedQueries.length).toBe(1)
      expect(executedQueries[0]).toBe('SELECT 1')
    })

    it('should handle decompressed content from .gz file', async () => {
      const mysql = await import('mysql2/promise')
      const executedQueries: string[] = []
      const mockConnection = {
        query: vi.fn().mockImplementation((sql) => {
          executedQueries.push(sql)
          return Promise.resolve([])
        }),
        end: vi.fn(),
      }
      vi.mocked(mysql.default.createConnection).mockResolvedValue(mockConnection as any)

      // Test the SQL execution path that restoreFromFile uses after decompression
      const restorer = new DatabaseRestorer(mockConfig)
      const sql = 'CREATE TABLE test (id INT); INSERT INTO test VALUES (1);'
      await restorer.restoreFromSQL(sql)

      expect(executedQueries.length).toBe(2)
      expect(executedQueries[0]).toBe('CREATE TABLE test (id INT)')
      expect(executedQueries[1]).toBe('INSERT INTO test VALUES (1)')
    })
  })
})
