import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type { AddressInfo } from 'node:net'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createServer, type InlineConfig, type ViteDevServer } from 'vite'
import { LOCAL_DEV_ORIGIN, strataWPDevServerSecurity } from '../dev-server-security'

describe('LOCAL_DEV_ORIGIN', () => {
  it.each([
    'http://localhost',
    'http://localhost:8888',
    'https://shop.localhost',
    'http://jonimms.local',
    'https://my-site.local:10003',
    'http://site.test',
    'https://site.ddev.site',
    'http://site.lndo.site',
    'http://127.0.0.1:8080',
    'http://[::1]:3000',
  ])('allows %s', (origin) => {
    expect(LOCAL_DEV_ORIGIN.test(origin)).toBe(true)
  })

  it.each([
    'https://evil.example',
    'https://local',
    'https://evil.local.example.com',
    'https://localhost.evil.com',
    'https://test',
    'http://127.0.0.1.evil.com',
    'null',
  ])('refuses %s', (origin) => {
    expect(LOCAL_DEV_ORIGIN.test(origin)).toBe(false)
  })
})

describe('strataWPDevServerSecurity on a running dev server', () => {
  const servers: ViteDevServer[] = []
  const dirs: string[] = []

  afterEach(async () => {
    await Promise.all(servers.splice(0).map((s) => s.close()))
    dirs.splice(0).forEach((d) => fs.rmSync(d, { recursive: true, force: true }))
    vi.restoreAllMocks()
  })

  async function serve(server: InlineConfig['server'] = {}) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'stratawp-devsec-'))
    dirs.push(root)
    fs.writeFileSync(path.join(root, '.stratawp-deploy.json'), '{"password":"hunter2"}')
    fs.writeFileSync(path.join(root, '.stratawp-sync.json'), '{"password":"hunter2"}')
    fs.writeFileSync(path.join(root, '.env'), 'SECRET=1')
    fs.writeFileSync(path.join(root, 'main.js'), 'export const ok = 1\n')
    const vite = await createServer({
      root,
      configFile: false,
      logLevel: 'silent',
      plugins: [strataWPDevServerSecurity()],
      server: { port: 0, host: '127.0.0.1', ...server },
    })
    await vite.listen()
    servers.push(vite)
    const { port } = vite.httpServer!.address() as AddressInfo
    return { vite, url: (p: string) => `http://127.0.0.1:${port}${p}` }
  }

  it('lets a local WordPress origin load modules, and gives other origins no CORS header', async () => {
    const { url } = await serve()
    const local = await fetch(url('/main.js'), { headers: { Origin: 'http://mysite.local' } })
    expect(local.status).toBe(200)
    expect(local.headers.get('access-control-allow-origin')).toBe('http://mysite.local')
    const evil = await fetch(url('/main.js'), { headers: { Origin: 'https://evil.example' } })
    expect(evil.headers.get('access-control-allow-origin')).toBeNull()
  })

  it('never serves StrataWP config files or .env, even with cors: true', async () => {
    const { url } = await serve({ cors: true })
    for (const file of ['/.stratawp-deploy.json', '/.stratawp-sync.json', '/.env']) {
      const res = await fetch(url(file), { headers: { Origin: 'https://evil.example' } })
      expect(await res.text(), file).not.toContain('hunter2')
      expect(res.status, file).not.toBe(200)
    }
  })

  it('keeps a theme-set server.cors and adds to its own deny list', async () => {
    const { vite } = await serve({
      cors: { origin: 'https://dev.example' },
      fs: { deny: ['*.secret'] },
    })
    expect(vite.config.server.cors).toEqual({ origin: 'https://dev.example' })
    expect(vite.config.server.fs.deny).toEqual(
      expect.arrayContaining(['*.secret', '.stratawp-*.json'])
    )
  })

  it('warns when server.cors is true', async () => {
    const { vite } = await serve({ cors: true })
    expect(vite.config.server.cors).toBe(true)
    const warn = vi.spyOn(vite.config.logger, 'warn')
    // configResolved ran before the spy; run it again to observe the warning.
    const plugin = strataWPDevServerSecurity()
    ;(plugin.configResolved as (c: typeof vite.config) => void)(vite.config)
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('server.cors is true'))
  })
})
