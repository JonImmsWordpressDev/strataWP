import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest'
import path from 'node:path'
import os from 'node:os'
import { mkdtemp, mkdir, readFile, rm, stat, writeFile, readdir } from 'node:fs/promises'
import sharp, { type SharpOptions } from 'sharp'
import { strataWPImages, variantWidths } from '../images'

describe('strataWPImages', () => {
  let dir: string

  async function fixture(name: string, width = 64): Promise<void> {
    await sharp({
      create: { width, height: 64, channels: 3, background: { r: 200, g: 100, b: 50 } },
    })
      .png()
      .toFile(path.join(dir, 'src/images', name))
  }

  beforeAll(async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), 'sw-images-'))
    await mkdir(path.join(dir, 'src/images'), { recursive: true })
    await fixture('hero.png')
  })

  afterAll(async () => {
    await rm(dir, { recursive: true, force: true })
  })

  async function exists(p: string): Promise<boolean> {
    try {
      await stat(p)
      return true
    } catch {
      return false
    }
  }

  async function run(options: Parameters<typeof strataWPImages>[0]) {
    const plugin = strataWPImages(options)
    // Simulate Vite resolving the config root to our temp dir.
    ;(plugin as any).configResolved({ root: dir })
    await (plugin as any).closeBundle()
  }

  it('optimizes a raster and emits sibling .avif and .webp by default', async () => {
    await run({})
    expect(await exists(path.join(dir, 'dist/images/hero.png'))).toBe(true)
    expect(await exists(path.join(dir, 'dist/images/hero.webp'))).toBe(true)
    expect(await exists(path.join(dir, 'dist/images/hero.avif'))).toBe(true)
  })

  it('optimizes an SVG, applies its styles and keeps the viewBox it scales by', async () => {
    const source = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24"><!-- note --><style>.a > .b:first-child{fill:red}</style><g class="a"><path class="b" d="M 10.0000 10.0000 L 20.0000 20.0000"/></g></svg>`
    await writeFile(path.join(dir, 'src/images/icon.svg'), source)
    await run({ dest: 'dist/images-svg' })
    const svg = await readFile(path.join(dir, 'dist/images-svg/icon.svg'), 'utf8')
    expect(svg).toContain('viewBox="0 0 24 24"')
    expect(svg).toContain('fill:red')
    expect(svg).not.toContain('<style>')
    expect(svg).not.toContain('note')
  })

  it('emits only the requested formats', async () => {
    await run({ dest: 'dist/images-webp-only', formats: ['webp'] })
    expect(await exists(path.join(dir, 'dist/images-webp-only/hero.webp'))).toBe(true)
    expect(await exists(path.join(dir, 'dist/images-webp-only/hero.avif'))).toBe(false)
  })

  it('still honours the legacy webp:false option', async () => {
    await run({ dest: 'dist/images-no-webp', webp: false })
    expect(await exists(path.join(dir, 'dist/images-no-webp/hero.avif'))).toBe(true)
    expect(await exists(path.join(dir, 'dist/images-no-webp/hero.webp'))).toBe(false)
  })

  it('does nothing when disabled', async () => {
    await run({ enabled: false, dest: 'dist/images-off' })
    expect(await exists(path.join(dir, 'dist/images-off'))).toBe(false)
  })

  it('finds siblings for an uppercase extension', async () => {
    await fixture('UPPER.PNG')
    await run({ dest: 'dist/images-upper' })
    expect(await exists(path.join(dir, 'dist/images-upper/UPPER.avif'))).toBe(true)
    expect(await exists(path.join(dir, 'dist/images-upper/UPPER.webp'))).toBe(true)
  })

  it('does not throw or leave partial siblings for a corrupt source', async () => {
    // A valid PNG header with the body cut off, as an interrupted copy would leave.
    const whole = await sharp({
      create: { width: 256, height: 256, channels: 3, background: { r: 10, g: 120, b: 200 } },
      noise: { type: 'gaussian', mean: 128, sigma: 60 },
    } as SharpOptions)
      .png()
      .toBuffer()
    await writeFile(
      path.join(dir, 'src/images/broken.png'),
      whole.subarray(0, Math.floor(whole.length * 0.6))
    )
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    await expect(run({ dest: 'dist/images-corrupt' })).resolves.toBeUndefined()
    const out = await readdir(path.join(dir, 'dist/images-corrupt'))
    expect(out).toContain('broken.png') // copied through unchanged
    expect(out).not.toContain('broken.avif')
    expect(out).not.toContain('broken.webp')
    expect(warn).toHaveBeenCalled()
    warn.mockRestore()
  })

  it('writes narrower copies in every format below the image width', async () => {
    await fixture('wide.jpg', 1000)
    await run({ dest: 'dist/images-widths', widths: [320, 640, 960, 1280] })
    const out = await readdir(path.join(dir, 'dist/images-widths'))
    for (const w of [320, 640, 960]) {
      for (const ext of ['jpg', 'avif', 'webp']) {
        expect(out).toContain(`wide-${w}w.${ext}`)
      }
    }
    expect(out.some((f) => f.startsWith('wide-1280w'))).toBe(false)
    // The 64px fixture is narrower than every width, so it gets none.
    expect(out.some((f) => /^hero-\d+w\./.test(f))).toBe(false)
    const meta = await sharp(path.join(dir, 'dist/images-widths/wide-640w.avif')).metadata()
    expect(meta.width).toBe(640)
  })

  it('writes no width variants with widths: false, or for a file already named like one', async () => {
    await fixture('banner-500w.png', 800)
    await run({ dest: 'dist/images-no-widths', widths: false })
    expect(
      (await readdir(path.join(dir, 'dist/images-no-widths'))).some(
        (f) => /-\d+w\./.test(f) && !f.startsWith('banner-500w.')
      )
    ).toBe(false)

    await run({ dest: 'dist/images-variant-name', widths: [320] })
    const out = await readdir(path.join(dir, 'dist/images-variant-name'))
    expect(out).toContain('banner-500w.png')
    expect(out).not.toContain('banner-500w-320w.png')
    expect(out).toContain('wide-320w.jpg')
  })
})

describe('variantWidths', () => {
  it('keeps the widths below the image width, sorted and unique', () => {
    expect(variantWidths(1000, [960, 320, 640, 320, 1000, 1280, 0, -5])).toEqual([320, 640, 960])
    expect(variantWidths(200, [320, 640])).toEqual([])
  })
})
