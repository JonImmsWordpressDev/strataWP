import { describe, it, expect, vi, afterEach } from 'vitest'
import {
  startExplorer,
  isExplorerMissing,
  toStartOptions,
  EXPLORER_MISSING_MESSAGE,
} from './explorer'

function notFound(specifier: string) {
  return Object.assign(
    new Error(`Cannot find package '${specifier}' imported from /x/cli/dist/index.js`),
    {
      code: 'ERR_MODULE_NOT_FOUND',
    }
  )
}

describe('explorer command', () => {
  afterEach(() => {
    process.exitCode = undefined
    vi.restoreAllMocks()
  })

  it('maps CLI options to start options', () => {
    expect(toStartOptions({})).toEqual({ port: 3000, host: undefined, open: true })
    expect(toStartOptions({ port: '4000', host: '0.0.0.0', open: false })).toEqual({
      port: 4000,
      host: '0.0.0.0',
      open: false,
    })
  })

  it('recognises only a missing @stratawp/explorer', () => {
    expect(isExplorerMissing(notFound('@stratawp/explorer'))).toBe(true)
    expect(isExplorerMissing(notFound('express'))).toBe(false)
    expect(isExplorerMissing(new Error("Cannot find package '@stratawp/explorer'"))).toBe(false)
    expect(isExplorerMissing(undefined)).toBe(false)
  })

  it('starts the explorer when it is installed', async () => {
    const startCommand = vi.fn()
    await startExplorer({ port: '4100' }, { load: async () => ({ startCommand }) })
    expect(startCommand).toHaveBeenCalledWith({ port: 4100, host: undefined, open: true })
  })

  it('says how to install the explorer when it is missing', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    await startExplorer({}, { load: () => Promise.reject(notFound('@stratawp/explorer')) })
    expect(error).toHaveBeenCalledWith(EXPLORER_MISSING_MESSAGE)
    expect(process.exitCode).toBe(1)
  })

  it('rethrows other load errors', async () => {
    await expect(
      startExplorer({}, { load: () => Promise.reject(notFound('express')) })
    ).rejects.toThrow(/express/)
  })
})
