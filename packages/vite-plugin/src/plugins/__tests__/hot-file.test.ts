import { describe, it, expect } from 'vitest'
import { existsSync, mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer as createNetServer, type AddressInfo } from 'node:net'
import { createServer } from 'vite'
import { resolveDevServerUrl, strataWPHotFile } from '../hot-file'

describe('resolveDevServerUrl', () => {
  it('prefers the url option, for Docker setups', () => {
    expect(
      resolveDevServerUrl({
        override: 'http://host.docker.internal:3000/',
        origin: 'http://localhost:3000',
      })
    ).toBe('http://host.docker.internal:3000')
  })

  it("falls back to Vite's server.origin", () => {
    expect(resolveDevServerUrl({ origin: 'http://localhost:3000/', port: 3001 })).toBe(
      'http://localhost:3000'
    )
  })

  it('then to localhost and the configured port', () => {
    expect(resolveDevServerUrl({ https: true, port: 3000 })).toBe('https://localhost:3000')
  })
})

describe('strataWPHotFile', () => {
  it('only applies while serving', () => {
    expect(strataWPHotFile().apply).toBe('serve')
  })

  it('writes dist/hot while the dev server runs and deletes it on close', async () => {
    const root = mkdtempSync(join(tmpdir(), 'stratawp-hot-'))
    const hotFile = join(root, 'dist', 'hot')

    // Hold the configured port, so Vite moves to another one: the hot file
    // must name the port the server really listens on.
    const blocker = createNetServer()
    await new Promise<void>((resolve) => blocker.listen(0, 'localhost', resolve))
    const busyPort = (blocker.address() as AddressInfo).port

    const server = await createServer({
      root,
      configFile: false,
      logLevel: 'silent',
      server: { port: busyPort, host: 'localhost' },
      plugins: [strataWPHotFile()],
    })
    await server.listen()
    const port = (server.httpServer!.address() as AddressInfo).port

    expect(port).not.toBe(busyPort)
    expect(readFileSync(hotFile, 'utf8')).toBe(`http://localhost:${port}`)

    await server.close()
    blocker.close()
    expect(existsSync(hotFile)).toBe(false)
  })

  it('writes the url option to a custom hot file path', async () => {
    const root = mkdtempSync(join(tmpdir(), 'stratawp-hot-'))
    const hotFile = join(root, 'build', 'hot')

    const server = await createServer({
      root,
      configFile: false,
      logLevel: 'silent',
      server: { port: 0, host: 'localhost' },
      plugins: [strataWPHotFile({ url: 'http://theme.test:3000', hotFile: 'build/hot' })],
    })
    await server.listen()

    expect(readFileSync(hotFile, 'utf8')).toBe('http://theme.test:3000')

    await server.close()
    expect(existsSync(hotFile)).toBe(false)
  })
})
