// packages/sync/src/ssh/connect.ts
import type { NodeSSH } from 'node-ssh'
import * as fs from 'fs/promises'
import * as path from 'path'
import * as os from 'os'
import type { SSHConfig } from '../types.js'
import { createHostVerifier } from './known-hosts.js'

/** Connect with password or key auth, checking the host key against known_hosts. */
export async function connectSsh(ssh: NodeSSH, config: SSHConfig): Promise<void> {
  const sshConfig: any = {
    host: config.host,
    port: config.port || 22,
    username: config.username,
  }

  if (config.password) {
    sshConfig.password = config.password
  } else if (config.privateKey) {
    sshConfig.privateKeyPath = config.privateKey.replace('~', os.homedir())
    if (config.passphrase) {
      sshConfig.passphrase = config.passphrase
    }
  } else {
    // Default to ~/.ssh/id_rsa
    const defaultKeyPath = path.join(os.homedir(), '.ssh', 'id_rsa')
    try {
      await fs.access(defaultKeyPath)
      sshConfig.privateKeyPath = defaultKeyPath
    } catch {
      // No default key found, connection may fail
    }
  }

  const { hostVerifier, takeError } = createHostVerifier({
    host: config.host,
    port: config.port || 22,
    knownHostsPath: config.knownHostsPath,
    hostKeyChecking: config.hostKeyChecking,
  })
  sshConfig.hostVerifier = hostVerifier

  try {
    await ssh.connect(sshConfig)
  } catch (error) {
    // ssh2 only says "Host denied"; throw the reason and fingerprint instead.
    throw takeError() ?? error
  }
}
