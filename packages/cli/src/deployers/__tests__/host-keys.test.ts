import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { generateKeyPairSync } from 'node:crypto'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { HostKeyError, fingerprintSha256 } from '@stratawp/sync'
import type { EnvironmentConfig } from '../../utils/deploy-config'

const { mockSshConnect, mockSftpConnect } = vi.hoisted(() => ({
  mockSshConnect: vi.fn(),
  mockSftpConnect: vi.fn(),
}))

vi.mock('node-ssh', () => ({
  NodeSSH: class {
    connect = mockSshConnect
    dispose = vi.fn()
    isConnected = vi.fn().mockReturnValue(true)
    execCommand = vi.fn().mockResolvedValue({ code: 0, stdout: 'exists', stderr: '' })
  },
}))

vi.mock('ssh2-sftp-client', () => ({
  default: class {
    connect = mockSftpConnect
    end = vi.fn()
  },
}))

vi.mock('execa', () => ({
  execa: vi.fn().mockRejectedValue(new Error('rsync not available')),
}))

import { SSHDeployer, rsyncSshCommand } from '../ssh.js'
import { FTPDeployer } from '../ftp.js'

/** An ed25519 public key in SSH wire format, as ssh2 hands it to hostVerifier. */
function sshKey(): Buffer {
  const der = generateKeyPairSync('ed25519').publicKey.export({ type: 'spki', format: 'der' })
  const field = (b: Buffer) => Buffer.concat([Buffer.from([0, 0, 0, b.length]), b])
  return Buffer.concat([field(Buffer.from('ssh-ed25519')), field(der.subarray(der.length - 32))])
}

/** Behave like ssh2: call hostVerifier with the server's key and fail when it says no. */
function serverOffers(key: Buffer) {
  return async (options: { hostVerifier?: (key: Buffer) => boolean }) => {
    if (!options.hostVerifier) throw new Error('test expects a hostVerifier')
    if (!options.hostVerifier(key)) throw new Error('Host denied (verification failed)')
  }
}

describe('SSH host key verification in deployers', () => {
  let dir: string
  let knownHostsPath: string
  let key: Buffer
  let config: EnvironmentConfig

  beforeEach(() => {
    vi.clearAllMocks()
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stratawp-deployer-hosts-'))
    knownHostsPath = path.join(dir, 'known_hosts')
    key = sshKey()
    config = {
      type: 'ssh',
      host: 'example.com',
      port: 22,
      username: 'deploy',
      password: 'secret',
      remotePath: '/var/www/theme',
      buildBefore: false,
      knownHostsPath,
    }
  })

  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true })
  })

  const trust = () =>
    fs.writeFileSync(knownHostsPath, `example.com ssh-ed25519 ${key.toString('base64')}\n`)

  describe('SSHDeployer', () => {
    it('connects when the server key is in known_hosts', async () => {
      trust()
      mockSshConnect.mockImplementation(serverOffers(key))

      await expect(new SSHDeployer(config).connect()).resolves.toBeUndefined()
    })

    it('refuses an unknown server with the fingerprint and how to trust it', async () => {
      mockSshConnect.mockImplementation(serverOffers(key))

      const error = await new SSHDeployer(config).connect().catch((e: unknown) => e)
      expect(error).toBeInstanceOf(HostKeyError)
      expect((error as Error).message).toContain(fingerprintSha256(key))
      expect((error as Error).message).toContain('ssh-keyscan')
    })

    it('refuses a server whose key changed', async () => {
      trust()
      mockSshConnect.mockImplementation(serverOffers(sshKey()))

      await expect(new SSHDeployer(config).connect()).rejects.toMatchObject({ reason: 'changed' })
    })

    it('surfaces host key failures from testConnection instead of returning false', async () => {
      mockSshConnect.mockImplementation(serverOffers(key))

      await expect(new SSHDeployer(config).testConnection()).rejects.toBeInstanceOf(HostKeyError)
    })

    it('still returns false from testConnection for other connection failures', async () => {
      mockSshConnect.mockRejectedValue(new Error('All configured authentication methods failed'))

      await expect(new SSHDeployer(config).testConnection()).resolves.toBe(false)
    })
  })

  describe('FTPDeployer over SFTP', () => {
    it('verifies the host key', async () => {
      mockSftpConnect.mockImplementation(serverOffers(key))
      const sftp = new FTPDeployer({ ...config, type: 'sftp' })

      await expect(sftp.connect()).rejects.toBeInstanceOf(HostKeyError)

      trust()
      await expect(sftp.connect()).resolves.toBeUndefined()
    })
  })

  describe('rsyncSshCommand', () => {
    it('never disables host key checking', () => {
      const command = rsyncSshCommand({ ...config, knownHostsPath: undefined })
      expect(command).not.toMatch(/StrictHostKeyChecking=no/)
      expect(command).toContain('-o StrictHostKeyChecking=yes')
      expect(command).not.toContain('UserKnownHostsFile')
    })

    it('passes accept-new, the port, the key and a custom known_hosts file through', () => {
      const command = rsyncSshCommand({
        ...config,
        port: 2222,
        privateKey: '/keys/deploy',
        hostKeyChecking: 'accept-new',
      })
      expect(command).toContain('ssh -p 2222')
      expect(command).toContain('-i "/keys/deploy"')
      expect(command).toContain('-o StrictHostKeyChecking=accept-new')
      expect(command).toContain(`-o UserKnownHostsFile="${knownHostsPath}"`)
    })
  })
})
