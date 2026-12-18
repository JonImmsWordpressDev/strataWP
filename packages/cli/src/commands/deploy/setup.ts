/**
 * Deployment Setup Command
 * Interactive configuration wizard for deployment environments
 */

import prompts from 'prompts'
import chalk from 'chalk'
import path from 'path'
import fs from 'fs-extra'
import ora from 'ora'
import { DeployConfigManager, deploySecretVar } from '../../utils/deploy-config'
import { FTPDeployer } from '../../deployers/ftp'
import { SSHDeployer } from '../../deployers/ssh'
import type { EnvironmentConfig } from '../../utils/deploy-config'
import { HostKeyError, trustHostKey } from '@stratawp/sync'

export async function setupCommand() {
  console.log(chalk.cyan('\n🚀 Deployment Setup Wizard\n'))
  console.log(
    chalk.white('This wizard will help you configure deployment for your StrataWP theme.\n')
  )

  const configManager = new DeployConfigManager()
  // Loads .env, so secrets already there can be used for the connection test.
  await configManager.load()

  const target = await configManager.setupTarget()
  const useProjectConfig = target.scope === 'project'
  if (useProjectConfig) {
    console.log(
      chalk.white(`Settings are saved for this theme only, in ${chalk.bold(target.path)}\n`)
    )
  } else {
    console.log(
      chalk.yellow(
        `This folder is not a theme (no style.css with a Theme Name header), so settings are saved in the global ${chalk.bold(target.path)}.\nEvery theme without its own .stratawp-deploy.json reads that file. Run deploy:setup in the theme folder to keep them apart.\n`
      )
    )
  }

  // Get environment name
  const { environmentName } = await prompts({
    type: 'text',
    name: 'environmentName',
    message: 'Environment name:',
    initial: 'production',
    validate: (value) => (value.length > 0 ? true : 'Environment name is required'),
  })

  if (!environmentName) {
    console.log(chalk.red('\n✖ Setup cancelled\n'))
    return
  }

  // Check if environment already exists in the file this run writes
  const exists = (await configManager.environmentNames(useProjectConfig)).includes(environmentName)
  if (exists) {
    console.log(chalk.yellow(`⚠️  Environment "${environmentName}" already exists.\n`))
    const { overwrite } = await prompts({
      type: 'confirm',
      name: 'overwrite',
      message: 'Do you want to reconfigure it?',
      initial: false,
    })

    if (!overwrite) {
      console.log(chalk.blue('\n✓ Setup cancelled. Existing config preserved.\n'))
      return
    }
  }

  // Choose deployment type
  const { deploymentType } = await prompts({
    type: 'select',
    name: 'deploymentType',
    message: 'Choose deployment type:',
    choices: [
      {
        title: 'SFTP (Secure FTP)',
        value: 'sftp',
        description: 'Encrypted file transfer - recommended for shared hosting',
      },
      {
        title: 'FTP',
        value: 'ftp',
        description: 'FTP over TLS (FTPS) by default - use SFTP if your host offers it',
      },
      {
        title: 'SSH/rsync',
        value: 'ssh',
        description: 'For VPS/cloud servers with SSH access',
      },
      {
        title: 'Git',
        value: 'git',
        description: 'For managed hosting (WP Engine, Flywheel)',
        disabled: true, // Phase 2
      },
    ],
  })

  if (!deploymentType) {
    console.log(chalk.red('\n✖ Setup cancelled\n'))
    return
  }

  // Get connection details
  const { host } = await prompts({
    type: 'text',
    name: 'host',
    message: 'Host (e.g., ftp.example.com):',
    validate: (value) => (value.length > 0 ? true : 'Host is required'),
  })

  if (!host) {
    console.log(chalk.red('\n✖ Setup cancelled\n'))
    return
  }

  const { port } = await prompts({
    type: 'number',
    name: 'port',
    message: 'Port:',
    initial: deploymentType === 'sftp' || deploymentType === 'ssh' ? 22 : 21,
  })

  // FTP: encrypt with TLS (FTPS) unless the user explicitly opts out
  let secure: boolean | undefined
  if (deploymentType === 'ftp') {
    const { useFtps } = await prompts({
      type: 'confirm',
      name: 'useFtps',
      message: 'Encrypt the connection with TLS (FTPS)? Most hosts support it.',
      initial: true,
    })
    secure = useFtps !== false

    if (!secure) {
      console.log(
        chalk.yellow(
          '\n⚠️  Plain FTP sends your password and files in plain text. Use SFTP if your host offers it.\n'
        )
      )
    }
  }

  const { username } = await prompts({
    type: 'text',
    name: 'username',
    message: 'Username:',
    validate: (value) => (value.length > 0 ? true : 'Username is required'),
  })

  if (!username) {
    console.log(chalk.red('\n✖ Setup cancelled\n'))
    return
  }

  // SSH-specific: Choose authentication method
  let authMethod: 'password' | 'key' = 'password'
  let privateKey: string | undefined
  // Secrets are saved as ${VAR} references to .env, never in plain text. What
  // the user types is only used to test the connection now.
  const secretVars: string[] = []
  let passphraseRef: string | undefined
  let testPassphrase: string | undefined
  let rsyncEnabled = false

  if (deploymentType === 'ssh') {
    const { auth } = await prompts({
      type: 'select',
      name: 'auth',
      message: 'Authentication method:',
      choices: [
        {
          title: 'SSH Key (Recommended)',
          value: 'key',
          description: 'Use private key authentication',
        },
        {
          title: 'Password',
          value: 'password',
          description: 'Use password authentication',
        },
      ],
    })

    authMethod = auth || 'key'

    if (authMethod === 'key') {
      const { keyPath } = await prompts({
        type: 'text',
        name: 'keyPath',
        message: 'Path to private key:',
        initial: '~/.ssh/id_rsa',
      })
      privateKey = keyPath

      const { hasPassphrase } = await prompts({
        type: 'confirm',
        name: 'hasPassphrase',
        message: 'Does your key have a passphrase?',
        initial: false,
      })

      if (hasPassphrase) {
        const passphraseVar = deploySecretVar(environmentName, 'PASSPHRASE')
        passphraseRef = `\${${passphraseVar}}`
        secretVars.push(passphraseVar)
        const { phrase } = await prompts({
          type: 'password',
          name: 'phrase',
          message: `Key passphrase, to test the connection now (saved as \${${passphraseVar}}; Enter to skip):`,
        })
        testPassphrase = phrase || process.env[passphraseVar]
      }
    }

    // Rsync option for SSH
    const { useRsync } = await prompts({
      type: 'confirm',
      name: 'useRsync',
      message: 'Use rsync for file transfers? (faster for large deployments)',
      initial: true,
    })
    rsyncEnabled = useRsync
  }

  // Password (FTP/SFTP, or SSH with password authentication)
  let passwordRef: string | undefined
  let testPassword: string | undefined

  if (deploymentType !== 'ssh' || authMethod === 'password') {
    const passwordVar = deploySecretVar(environmentName, 'PASSWORD')
    passwordRef = `\${${passwordVar}}`
    secretVars.push(passwordVar)
    const { pwd } = await prompts({
      type: 'password',
      name: 'pwd',
      message: `Password, to test the connection now (saved as \${${passwordVar}}; Enter to skip):`,
    })
    testPassword = pwd || process.env[passwordVar]
  }

  const { remotePath } = await prompts({
    type: 'text',
    name: 'remotePath',
    message: 'Remote path (e.g., /public_html/wp-content/themes/my-theme):',
    validate: (value) => (value.length > 0 ? true : 'Remote path is required'),
  })

  if (!remotePath) {
    console.log(chalk.red('\n✖ Setup cancelled\n'))
    return
  }

  // Backups (SSH only: FTP/SFTP deploys do not copy the theme)
  let backupPath: string | undefined
  if (deploymentType === 'ssh') {
    const defaultBackupPath = `~/.stratawp-backups/${path.posix.basename(remotePath.replace(/\/+$/, ''))}`
    const answer = await prompts({
      type: 'text',
      name: 'backupPath',
      message: 'Backup directory on the server (keep it outside the web root; ~ is your SSH home):',
      initial: defaultBackupPath,
    })
    const chosen = typeof answer.backupPath === 'string' ? answer.backupPath.trim() : ''
    if (chosen && chosen !== defaultBackupPath) backupPath = chosen
  }

  // Build settings
  const { buildBefore } = await prompts({
    type: 'confirm',
    name: 'buildBefore',
    message: 'Build theme before deployment?',
    initial: true,
  })

  // Database migration
  const { enableDatabase } = await prompts({
    type: 'confirm',
    name: 'enableDatabase',
    message: 'Enable database URL migration (search-replace)?',
    initial: true,
  })

  let databaseConfig
  if (enableDatabase) {
    const { localUrl, remoteUrl } = await prompts([
      {
        type: 'text',
        name: 'localUrl',
        message: 'Local site URL (e.g., http://localhost:8888):',
        initial: 'http://localhost:8888',
      },
      {
        type: 'text',
        name: 'remoteUrl',
        message: 'Remote site URL (e.g., https://example.com):',
      },
    ])

    if (localUrl && remoteUrl) {
      databaseConfig = {
        enabled: true,
        localUrl,
        remoteUrl,
      }
    }
  }

  // Create environment config
  const envConfig: EnvironmentConfig = {
    type: deploymentType,
    host,
    port,
    username,
    password: passwordRef,
    privateKey,
    remotePath,
    buildBefore,
    database: databaseConfig,
    ...(secure === undefined ? {} : { secure }),
    ...(backupPath ? { backupPath } : {}),
  }

  // Add SSH-specific config
  if (deploymentType === 'ssh') {
    if (passphraseRef) {
      envConfig.passphrase = passphraseRef
    }
    if (rsyncEnabled) {
      envConfig.rsync = {
        enabled: true,
        deleteOrphaned: false,
      }
    }
  }

  // Test connection
  console.log(chalk.yellow('\n⏳ Testing connection...\n'))

  // At most one retry, after the user trusts an unknown SSH host key.
  let trustedHostKey = false
  for (;;) {
    const spinner = ora('Connecting to server').start()

    try {
      // The saved config holds ${VAR} references; test with the secrets themselves.
      const testConfig: EnvironmentConfig = {
        ...envConfig,
        ...(testPassword ? { password: testPassword } : {}),
        ...(testPassphrase ? { passphrase: testPassphrase } : {}),
      }
      const deployer =
        deploymentType === 'ssh' ? new SSHDeployer(testConfig) : new FTPDeployer(testConfig)
      const testResult = await deployer.testConnection()

      if (testResult) {
        spinner.succeed(chalk.green('Connection successful!'))
        break
      }
      spinner.fail(chalk.red('Connection failed'))
    } catch (error) {
      if (error instanceof HostKeyError && error.reason === 'unknown' && !trustedHostKey) {
        spinner.warn(chalk.yellow(`${error.host} is not a known SSH host yet`))
        console.log(
          chalk.white(
            `\n  The server offered a ${error.keyType} key with fingerprint:\n  ${chalk.bold(error.fingerprint)}\n`
          )
        )
        console.log(
          chalk.white(
            '  Check it against the fingerprint your host publishes before you trust it.\n'
          )
        )
        const { trust } = await prompts({
          type: 'confirm',
          name: 'trust',
          message: `Trust this host key and add it to ${error.knownHostsPath}?`,
          initial: false,
        })

        if (trust) {
          trustHostKey(error.key, {
            host: error.host,
            port: error.port,
            knownHostsPath: error.knownHostsPath,
          })
          trustedHostKey = true
          continue
        }
      } else {
        spinner.fail(chalk.red('Connection test failed'))
        console.log(
          chalk.red(`Error: ${error instanceof Error ? error.message : 'Unknown error'}\n`)
        )
      }
    }

    const { saveAnyway } = await prompts({
      type: 'confirm',
      name: 'saveAnyway',
      message: 'Save configuration anyway?',
      initial: false,
    })

    if (!saveAnyway) {
      console.log(chalk.red('\n✖ Setup cancelled\n'))
      return
    }
    break
  }

  // Save configuration
  try {
    // A theme that used the global file until now stops reading it once it has
    // its own: offer to bring the environments it relied on along.
    if (useProjectConfig && !(await fs.pathExists(target.path))) {
      const globalEnvironments = (await configManager.environmentNames(false)).filter(
        (name) => name !== environmentName
      )
      if (globalEnvironments.length > 0) {
        console.log(
          chalk.yellow(
            `\n⚠️  Once this theme has ${path.basename(target.path)}, it no longer reads the global ${configManager.getConfigPath()}, which has: ${globalEnvironments.join(', ')}`
          )
        )
        const { copy } = await prompts({
          type: 'multiselect',
          name: 'copy',
          message: 'Copy any of them into this theme? (only ones this theme deploys to)',
          choices: globalEnvironments.map((name) => ({ title: name, value: name })),
          hint: 'Space to select, Enter to confirm',
        })
        await configManager.seedProjectFromGlobal(Array.isArray(copy) ? copy : [])
      }
    }

    await configManager.saveEnvironment(environmentName, envConfig, useProjectConfig)
    console.log(chalk.green(`\n✓ Saved "${environmentName}" to ${chalk.bold(target.path)}\n`))

    if (secretVars.length > 0) {
      console.log(
        chalk.yellow(
          `📝 Secrets are not saved in that file. Add them to ${path.join(process.cwd(), '.env')}:\n${secretVars.map((name) => `   ${name}=...`).join('\n')}\n`
        )
      )
      await configManager.createEnvExample()
      console.log(chalk.blue('✓ Updated .env.example file\n'))
    }

    // Show next steps
    console.log(chalk.cyan('Next steps:\n'))
    console.log(
      chalk.white(`  1. Deploy your theme: ${chalk.cyan(`stratawp deploy ${environmentName}`)}`)
    )
    console.log(chalk.white(`  2. List environments: ${chalk.cyan('stratawp deploy:list')}`))
    console.log(
      chalk.white(`  3. Test connection: ${chalk.cyan(`stratawp deploy:test ${environmentName}`)}`)
    )
    console.log('')
  } catch (error) {
    console.log(
      chalk.red(
        `\n✖ Failed to save configuration: ${error instanceof Error ? error.message : 'Unknown error'}\n`
      )
    )
  }
}
