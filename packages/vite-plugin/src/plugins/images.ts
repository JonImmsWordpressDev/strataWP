/**
 * StrataWP Images Plugin
 *
 * Build-time raster optimization (sharp), SVG optimization (svgo),
 * sibling .avif/.webp generation, and narrower width variants
 * (`hero-640w.jpg`, `.avif`, `.webp`) for `srcset`. Runs in
 * `closeBundle` so it operates on the theme's source images independently
 * of Vite's import graph.
 */
import type { Plugin } from 'vite'
import path from 'node:path'
import { stat, mkdir, readFile, writeFile, copyFile } from 'node:fs/promises'
import fg from 'fast-glob'
import sharp from 'sharp'
import { optimize as svgoOptimize } from 'svgo'
import type { ImageOptions } from '../types'

/** Widths written below each raster's own width, for `srcset`. */
export const DEFAULT_IMAGE_WIDTHS = [320, 640, 960, 1280, 1920]

/** A built file name that is itself a width variant, e.g. `hero-640w.jpg`. */
const WIDTH_VARIANT = /-\d+w\.[^./]+$/i

/**
 * The widths to write for an image `width` pixels wide: every configured
 * width strictly narrower than the image, ascending, without duplicates.
 */
export function variantWidths(width: number, widths: readonly number[]): number[] {
  return [...new Set(widths.map((w) => Math.round(w)))]
    .filter((w) => Number.isFinite(w) && w > 0 && w < width)
    .sort((a, b) => a - b)
}

export function strataWPImages(options: ImageOptions = {}): Plugin {
  const {
    enabled = true,
    src = 'src/images',
    dest = 'dist/images',
    webp = true,
    quality = {},
  } = options
  const widths = options.widths === false ? [] : (options.widths ?? DEFAULT_IMAGE_WIDTHS)
  const formats = (options.formats ?? ['avif', 'webp']).filter(
    (format) => !(format === 'webp' && webp === false)
  )
  const jpegQuality = quality.jpeg ?? 75
  const pngQuality = quality.png ?? 80
  const siblingQuality = { avif: quality.avif ?? 50, webp: quality.webp ?? 75 }

  let root = process.cwd()

  return {
    name: 'stratawp:images',
    apply: 'build',

    configResolved(config) {
      root = config.root
    },

    async closeBundle() {
      if (!enabled) {
        return
      }

      const srcRoot = path.resolve(root, src)
      const destRoot = path.resolve(root, dest)

      const files = await fg('**/*.{jpg,jpeg,png,gif,svg}', {
        cwd: srcRoot,
        caseSensitiveMatch: false,
        onlyFiles: true,
      })

      for (const rel of files) {
        const srcFile = path.join(srcRoot, rel)
        const destFile = path.join(destRoot, rel)
        const ext = path.extname(rel).toLowerCase()

        await mkdir(path.dirname(destFile), { recursive: true })

        if (await isNewer(srcFile, destFile)) {
          try {
            if (ext === '.svg') {
              const code = await readFile(srcFile, 'utf8')
              const result = svgoOptimize(code, {
                multipass: true,
                plugins: [
                  { name: 'preset-default', params: { overrides: { removeViewBox: false } } },
                ],
              })
              await writeFile(destFile, result.data, 'utf8')
            } else if (ext === '.jpg' || ext === '.jpeg') {
              await sharp(srcFile, { sequentialRead: true })
                .rotate()
                .jpeg({ quality: jpegQuality, mozjpeg: true, progressive: true })
                .toFile(destFile)
            } else if (ext === '.png') {
              await sharp(srcFile, { sequentialRead: true })
                .rotate()
                .png({ quality: pngQuality, compressionLevel: 9, adaptiveFiltering: true })
                .toFile(destFile)
            } else {
              await copyFile(srcFile, destFile)
            }
          } catch {
            // sharp/svgo failure → copy through unchanged so the build never breaks.
            await copyFile(srcFile, destFile)
          }
        }

        // Sibling .avif / .webp for raster photos.
        if (ext === '.jpg' || ext === '.jpeg' || ext === '.png') {
          for (const format of formats) {
            const siblingFile = destFile.replace(/\.[^.]+$/i, `.${format}`)
            if (!(await isNewer(srcFile, siblingFile))) {
              continue
            }
            try {
              // Encode fully in memory first so a failed encode never leaves
              // a partial file on disk.
              await writeFile(siblingFile, await encode(srcFile, format))
            } catch (error) {
              console.warn(
                `[stratawp:images] skipped ${format} for ${rel}: ${
                  error instanceof Error ? error.message : String(error)
                }`
              )
            }
          }

          // Narrower copies of the original and each sibling, for srcset.
          // A source already named like a variant would collide with the
          // variants of another image, so it gets none.
          if (widths.length === 0 || WIDTH_VARIANT.test(rel)) {
            continue
          }
          let width = 0
          try {
            const meta = await sharp(srcFile).metadata()
            // EXIF orientations 5-8 rotate by 90 degrees, and `.rotate()` applies them.
            width = (meta.orientation ?? 1) >= 5 ? (meta.height ?? 0) : (meta.width ?? 0)
          } catch {
            continue // unreadable source: already reported above
          }
          for (const w of variantWidths(width, widths)) {
            for (const format of [ext.slice(1), ...formats]) {
              const variantFile = destFile.replace(/\.[^.]+$/i, `-${w}w.${format}`)
              if (!(await isNewer(srcFile, variantFile))) {
                continue
              }
              try {
                await writeFile(variantFile, await encode(srcFile, format, w))
              } catch (error) {
                console.warn(
                  `[stratawp:images] skipped ${w}w ${format} for ${rel}: ${
                    error instanceof Error ? error.message : String(error)
                  }`
                )
              }
            }
          }
        }
      }
    },
  }

  function encode(srcFile: string, format: string, width?: number): Promise<Buffer> {
    let pipeline = sharp(srcFile, { sequentialRead: true }).rotate()
    if (width) {
      pipeline = pipeline.resize({ width, withoutEnlargement: true })
    }
    switch (format) {
      case 'avif':
        return pipeline.avif({ quality: siblingQuality.avif }).toBuffer()
      case 'webp':
        return pipeline.webp({ quality: siblingQuality.webp }).toBuffer()
      case 'png':
        return pipeline
          .png({ quality: pngQuality, compressionLevel: 9, adaptiveFiltering: true })
          .toBuffer()
      default:
        return pipeline.jpeg({ quality: jpegQuality, mozjpeg: true, progressive: true }).toBuffer()
    }
  }
}

async function isNewer(src: string, dest: string): Promise<boolean> {
  try {
    const [s, d] = await Promise.all([stat(src), stat(dest)])
    return s.mtimeMs > d.mtimeMs
  } catch {
    return true // dest missing (or unreadable) → (re)generate
  }
}
