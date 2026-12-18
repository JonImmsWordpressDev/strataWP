import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { EnvironmentConfig } from '../../utils/deploy-config'
import type { FileRecord } from '../../utils/file-filter'

const { sftp, ftp, ssh } = vi.hoisted(() => ({
  sftp: { connect: vi.fn(), end: vi.fn(), delete: vi.fn(), fastPut: vi.fn(), mkdir: vi.fn() },
  ftp: {
    access: vi.fn(),
    close: vi.fn(),
    remove: vi.fn(),
    uploadFrom: vi.fn(),
    ensureDir: vi.fn(),
  },
  ssh: { connect: vi.fn(), dispose: vi.fn(), isConnected: vi.fn(), execCommand: vi.fn() },
}))

vi.mock('ssh2-sftp-client', () => ({
  default: class {
    connect = sftp.connect
    end = sftp.end
    delete = sftp.delete
    fastPut = sftp.fastPut
    mkdir = sftp.mkdir
  },
}))

vi.mock('basic-ftp', () => ({
  Client: class {
    ftp = { verbose: false }
    access = ftp.access
    close = ftp.close
    remove = ftp.remove
    uploadFrom = ftp.uploadFrom
    ensureDir = ftp.ensureDir
  },
}))

vi.mock('node-ssh', () => ({
  NodeSSH: class {
    connect = ssh.connect
    dispose = ssh.dispose
    isConnected = ssh.isConnected
    execCommand = ssh.execCommand
  },
}))

vi.mock('execa', () => ({ execa: vi.fn().mockRejectedValue(new Error('rsync not available')) }))

import { orphanRemotePaths } from '../base.js'
import { FTPDeployer } from '../ftp.js'
import { SSHDeployer } from '../ssh.js'

const REMOTE = '/var/www/wp-content/themes/acme'

const record = (relativePath: string, remotePath = `${REMOTE}/${relativePath}`): FileRecord => ({
  localPath: `/local/${relativePath}`,
  remotePath,
  relativePath,
  size: 1,
  hash: 'h',
  modified: 0,
})

const base = (type: EnvironmentConfig['type'], port: number): EnvironmentConfig => ({
  type,
  host: 'example.com',
  port,
  username: 'deploy',
  password: 'secret',
  remotePath: REMOTE,
  buildBefore: false,
})

beforeEach(() => {
  vi.clearAllMocks()
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'log').mockImplementation(() => {})
  ssh.isConnected.mockReturnValue(true)
  ssh.execCommand.mockResolvedValue({ code: 0, stdout: '', stderr: '' })
})

describe('orphanRemotePaths', () => {
  it('rebuilds each path under the current remotePath', () => {
    const result = orphanRemotePaths(
      [record('templates/old.html', '/somewhere/else/templates/old.html'), record('a b.css')],
      `${REMOTE}/`
    )
    expect(result).toEqual({
      paths: [`${REMOTE}/templates/old.html`, `${REMOTE}/a b.css`],
      refused: [],
    })
  })

  it('refuses paths that are not inside the theme', () => {
    const hostile = [
      '../other-theme/style.css',
      'a/../../x',
      '/etc/passwd',
      'C:/x',
      '',
      'a//b',
      './x',
      'x\0y',
    ]
    const result = orphanRemotePaths(
      hostile.map((p) => record(p)),
      REMOTE
    )
    expect(result.paths).toEqual([])
    expect(result.refused).toEqual(hostile)
  })

  it('refuses everything when remotePath is the server root', () => {
    expect(orphanRemotePaths([record('style.css')], '/').paths).toEqual([])
  })
})

describe('deploy deletes files removed locally', () => {
  const orphans = [record('templates/old.html'), record('../outside.php')]

  it('SFTP deletes only the orphans inside the theme', async () => {
    const result = await new FTPDeployer(base('sftp', 22)).deploy([], {
      deleteOrphaned: true,
      orphanedFiles: orphans,
      validate: false,
    })
    expect(result.success).toBe(true)
    expect(result.filesDeleted).toBe(1)
    expect(sftp.delete.mock.calls).toEqual([[`${REMOTE}/templates/old.html`]])
  })

  it('FTP deletes only the orphans inside the theme', async () => {
    const result = await new FTPDeployer(base('ftp', 21)).deploy([], {
      deleteOrphaned: true,
      orphanedFiles: orphans,
      validate: false,
    })
    expect(result.success).toBe(true)
    expect(result.filesDeleted).toBe(1)
    expect(ftp.remove.mock.calls).toEqual([[`${REMOTE}/templates/old.html`]])
  })

  it('SSH runs rm for the orphans inside the theme', async () => {
    const result = await new SSHDeployer(base('ssh', 22)).deploy([], {
      deleteOrphaned: true,
      orphanedFiles: orphans,
      validate: false,
      postDeploy: { clearCache: false, resetOpcache: false },
    })
    expect(result.success).toBe(true)
    expect(result.filesDeleted).toBe(1)
    const rm = ssh.execCommand.mock.calls
      .map((c) => c[0] as string)
      .filter((c) => c.startsWith('rm '))
    expect(rm).toEqual([`rm -f -- '${REMOTE}/templates/old.html'`])
  })

  it('deletes nothing when deleteOrphaned is off', async () => {
    const result = await new FTPDeployer(base('sftp', 22)).deploy([], {
      deleteOrphaned: false,
      orphanedFiles: orphans,
      validate: false,
    })
    expect(result.filesDeleted).toBe(0)
    expect(sftp.delete).not.toHaveBeenCalled()
  })
})
