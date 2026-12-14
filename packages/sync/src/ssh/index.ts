// packages/sync/src/ssh/index.ts
export {
  HostKeyError,
  createHostVerifier,
  defaultKnownHostsPath,
  fingerprintSha256,
  knownHostsName,
  trustHostKey,
  verifyHostKey,
} from './known-hosts.js'
export type { HostKeyChecking, HostKeyFailure, HostKeyOptions } from './known-hosts.js'
