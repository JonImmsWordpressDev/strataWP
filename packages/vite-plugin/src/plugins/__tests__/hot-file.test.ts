import { describe, it, expect } from 'vitest'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer as createNetServer, type AddressInfo } from 'node:net'
import { createServer } from 'vite'
import { resolveDevServerUrl, staleOriginPort, strataWPHotFile } from '../hot-file'

/** A free port. Vite reads `port: 0` as unset and starts at 5173, which a dev server may hold. */
async function freePort(): Promise<number> {
  const probe = createNetServer()
  await new Promise<void>((resolve) => probe.listen(0, 'localhost', resolve))
  const { port } = probe.address() as AddressInfo
  await new Promise((resolve) => probe.close(resolve))
  return port
}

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

describe('staleOriginPort', () => {
  it('names the port a localhost origin points at when the server is elsewhere', () => {
    expect(staleOriginPort('http://localhost:3000', 4000)).toBe(3000)
    expect(staleOriginPort('http://127.0.0.1:3000', 4000)).toBe(3000)
    expect(staleOriginPort('https://localhost', 4000)).toBe(443)
  })

  it('is null when the ports match, the port is unknown or the host is not local', () => {
    expect(staleOriginPort('http://localhost:3000', 3000)).toBeNull()
    expect(staleOriginPort('http://localhost:3000', undefined)).toBeNull()
    expect(staleOriginPort('http://host.docker.internal:3000', 4000)).toBeNull()
    expect(staleOriginPort('not a url', 4000)).toBeNull()
  })
})

describe('strataWPHotFile', () => {
  it('only applies while serving', () => {
    expect(strataWPHotFile().apply).toBe('serve')
  })

  it('writes dist/hot while the dev server runs and deletes it on close', async () => {
    const root = mkdtempSync(join(realpathSync(tmpdir()), 'stratawp-hot-'))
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
    const root = mkdtempSync(join(realpathSync(tmpdir()), 'stratawp-hot-'))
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

  it('points server.origin and CSS asset URLs at the port the server listens on', async () => {
    const root = mkdtempSync(join(realpathSync(tmpdir()), 'stratawp-hot-'))
    mkdirSync(join(root, 'src'))
    writeFileSync(join(root, 'src', 'main.css'), '.a{background:url(./img.png)}')
    writeFileSync(join(root, 'src', 'img.png'), 'png')

    const server = await createServer({
      root,
      configFile: false,
      logLevel: 'silent',
      server: { port: await freePort(), host: 'localhost' },
      plugins: [strataWPHotFile()],
    })
    await server.listen()
    const { address, family, port } = server.httpServer!.address() as AddressInfo
    const url = `http://localhost:${port}`
    // Fetch the address the server is bound to, not `localhost`: in a container without an
    // outside IPv6 address the server binds ::1, while fetch resolves localhost to 127.0.0.1.
    const bound = `http://${family === 'IPv6' ? `[${address}]` : address}:${port}`

    expect(readFileSync(join(root, 'dist', 'hot'), 'utf8')).toBe(url)
    expect(server.config.server.origin).toBe(url)
    const css = await (await fetch(`${bound}/src/main.css?direct`)).text()
    expect(css).toContain(`url(${url}/src/img.png)`)

    await server.close()
  })

  it('keeps an explicit server.origin and warns when it names another local port', async () => {
    const root = mkdtempSync(join(realpathSync(tmpdir()), 'stratawp-hot-'))
    const warnings: string[] = []
    const server = await createServer({
      root,
      configFile: false,
      logLevel: 'silent',
      server: { port: 0, host: 'localhost', origin: 'http://localhost:1' },
      plugins: [strataWPHotFile()],
    })
    const warn = server.config.logger.warn
    server.config.logger.warn = (msg, opts) => {
      warnings.push(msg)
      warn(msg, opts)
    }
    await server.listen()

    expect(readFileSync(join(root, 'dist', 'hot'), 'utf8')).toBe('http://localhost:1')
    expect(server.config.server.origin).toBe('http://localhost:1')
    expect(warnings.join('\n')).toContain('Remove server.origin')

    await server.close()
  })
})
