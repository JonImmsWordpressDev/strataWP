import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest'
import type { EnvironmentConfig } from '../../utils/deploy-config'

const { mockAccess } = vi.hoisted(() => ({ mockAccess: vi.fn() }))

vi.mock('basic-ftp', () => ({
  Client: class {
    ftp = { verbose: false }
    access = mockAccess
    close = vi.fn()
  },
}))

import { FTPDeployer } from '../ftp.js'

describe('FTPDeployer TLS', () => {
  let config: EnvironmentConfig
  let warn: MockInstance<Parameters<Console['warn']>, void>

  beforeEach(() => {
    vi.clearAllMocks()
    mockAccess.mockResolvedValue(undefined)
    warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    config = {
      type: 'ftp',
      host: 'ftp.example.com',
      port: 21,
      username: 'deploy',
      password: 'secret',
      remotePath: '/public_html/wp-content/themes/my-theme',
      buildBefore: false,
    }
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  const accessOptions = () => mockAccess.mock.calls[0][0]

  it('uses FTPS (explicit TLS) when secure is not set', async () => {
    await new FTPDeployer(config).connect()

    expect(accessOptions().secure).toBe(true)
    expect(warn).not.toHaveBeenCalled()
  })

  it('uses implicit FTPS on port 990 when secure is not set', async () => {
    await new FTPDeployer({ ...config, port: 990 }).connect()

    expect(accessOptions().secure).toBe('implicit')
  })

  it('keeps an explicit secure: true', async () => {
    await new FTPDeployer({ ...config, secure: true }).connect()

    expect(accessOptions().secure).toBe(true)
  })

  it('only sends credentials in plain text when secure is explicitly false, and warns', async () => {
    await new FTPDeployer({ ...config, secure: false }).connect()

    expect(accessOptions().secure).toBe(false)
    expect(warn).toHaveBeenCalledWith(expect.stringMatching(/plain text/i))
  })

  it('verifies the server certificate', async () => {
    await new FTPDeployer(config).connect()

    expect(accessOptions().secureOptions?.rejectUnauthorized).not.toBe(false)
  })

  it('explains how to proceed when the server does not support FTPS', async () => {
    mockAccess.mockRejectedValue(new Error('530 Please login with USER and PASS.'))

    const error = await new FTPDeployer(config).connect().catch((e: unknown) => e)

    expect((error as Error).message).toContain('530 Please login with USER and PASS.')
    expect((error as Error).message).toContain('SFTP')
    expect((error as Error).message).toContain('"secure": false')
  })

  it('does not suggest disabling TLS when TLS was already off', async () => {
    mockAccess.mockRejectedValue(new Error('530 Login incorrect.'))

    const error = await new FTPDeployer({ ...config, secure: false })
      .connect()
      .catch((e: unknown) => e)

    expect((error as Error).message).not.toContain('"secure": false')
  })
})
