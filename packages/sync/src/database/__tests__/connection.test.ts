// packages/sync/src/database/__tests__/connection.test.ts
import { describe, expect, it, vi } from 'vitest'
import { connectionOptions, tlsOptions } from '../connection.js'

const base = { host: 'db.example.com', user: 'u', password: 'p', database: 'wp' }
const PEM = '-----BEGIN CERTIFICATE-----\nMIIB\n-----END CERTIFICATE-----\n'

describe('tlsOptions', () => {
  it('connects in plaintext when ssl is unset or false', () => {
    expect(tlsOptions(undefined)).toBeUndefined()
    expect(tlsOptions(false)).toBeUndefined()
  })

  it('verifies the server certificate unless rejectUnauthorized is false', () => {
    expect(tlsOptions({})).toEqual({ rejectUnauthorized: true })
    expect(tlsOptions({ rejectUnauthorized: false })).toEqual({ rejectUnauthorized: false })
  })

  it('takes the CA as PEM text, or reads it from a file', () => {
    expect(tlsOptions({ ca: PEM })).toEqual({ ca: PEM, rejectUnauthorized: true })

    const readFile = vi.fn(() => PEM)
    expect(tlsOptions({ ca: '/etc/ssl/db-ca.pem' }, readFile)).toEqual({
      ca: PEM,
      rejectUnauthorized: true,
    })
    expect(readFile).toHaveBeenCalledWith('/etc/ssl/db-ca.pem')
  })

  it('names the CA file when it cannot be read', () => {
    const readFile = () => {
      throw new Error('ENOENT')
    }
    expect(() => tlsOptions({ ca: '/missing/ca.pem' }, readFile)).toThrow(
      /CA certificate \/missing\/ca\.pem: ENOENT/
    )
  })
})

describe('connectionOptions', () => {
  it('passes ssl and socketPath to mysql2 only when set', () => {
    expect(connectionOptions(base)).toEqual({ ...base, port: 3306 })
    expect(connectionOptions({ ...base, ssl: {} })).toEqual({
      ...base,
      port: 3306,
      ssl: { rejectUnauthorized: true },
    })
    expect(connectionOptions({ ...base, socketPath: '/tmp/mysql.sock' })).toMatchObject({
      socketPath: '/tmp/mysql.sock',
    })
  })

  it('never turns on multipleStatements', () => {
    expect(connectionOptions({ ...base, ssl: {} })).not.toHaveProperty('multipleStatements')
  })
})
