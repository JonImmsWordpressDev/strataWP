/**
 * Resolve a deploy environment into something bake can read a site through.
 */

import { DeployConfigManager, type EnvironmentConfig } from '../utils/deploy-config'
import { BakeError } from './errors'

export type BakeEnvironment =
  | { name: string; kind: 'local'; wpCli: string[]; wpPath?: string }
  | { name: string; kind: 'ssh'; config: EnvironmentConfig; wpPath?: string }

export async function loadBakeEnvironment(
  themeDir: string,
  name: string,
  options: {
    loadDotEnv?: boolean
    /** Refuse a global-config environment whose remotePath is not this theme's folder (for writes). */
    checkGlobalFallback?: boolean
    useGlobalConfig?: boolean
  } = {}
): Promise<BakeEnvironment> {
  const manager = new DeployConfigManager(themeDir, { loadDotEnv: options.loadDotEnv })
  const config = await manager.loadEnvironment(name)
  if (!config) {
    throw new BakeError(`Environment "${name}" not found in the deploy config.`)
  }
  if (options.checkGlobalFallback && !options.useGlobalConfig) {
    const refusal = await manager.globalFallbackRefusal(name, config)
    if (refusal) throw new BakeError(refusal)
  }

  switch (config.type) {
    case 'local': {
      const wpCli = (config.wpCli ?? '').trim().split(/\s+/).filter(Boolean)
      if (wpCli.length === 0) {
        throw new BakeError(
          `Environment "${name}" is a local environment and needs a wpCli command (for example "wp").`
        )
      }
      return { name, kind: 'local', wpCli, ...(config.wpPath ? { wpPath: config.wpPath } : {}) }
    }
    case 'ssh':
    case 'sftp': {
      const wpPath = config.postDeploy?.wpRootPath
      return { name, kind: 'ssh', config, ...(wpPath ? { wpPath } : {}) }
    }
    default:
      throw new BakeError(
        `Environment "${name}" has type "${config.type}"; bake needs an ssh or local environment.`
      )
  }
}
