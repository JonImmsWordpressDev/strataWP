import chalk from 'chalk'
import ora from 'ora'
import { execa } from 'execa'
import fs from 'fs-extra'
import path from 'path'
import { gzipSync } from 'zlib'

interface BuildOptions {
  analyze?: boolean
}

export interface DistFile {
  /** Path inside dist/, with forward slashes. */
  path: string
  size: number
  /** Gzipped size, or null for formats that are already compressed. */
  gzip: number | null
}

const TEXT_FILE = /\.(?:[cm]?js|css|json|svg|html|php|xml|txt)$/

/** The files in dist/ that ship (no source maps or dotfiles), largest first. */
export async function measureDist(distDir: string): Promise<DistFile[]> {
  const files: DistFile[] = []

  async function walk(dir: string): Promise<void> {
    for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
      if (entry.name.startsWith('.') || entry.name.endsWith('.map')) continue
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) {
        await walk(full)
      } else if (entry.isFile()) {
        const content = await fs.readFile(full)
        files.push({
          path: path.relative(distDir, full).replace(/\\/g, '/'),
          size: content.length,
          gzip: TEXT_FILE.test(entry.name) ? gzipSync(content).length : null,
        })
      }
    }
  }

  await walk(distDir)
  return files.sort((a, b) => b.size - a.size || a.path.localeCompare(b.path))
}

/** A table of the largest files, then what was left out and the total. */
export function formatDistReport(files: DistFile[], limit = 25): string {
  const kb = (bytes: number) => `${(bytes / 1024).toFixed(1)} KB`
  const sum = (list: DistFile[]) => list.reduce((total, file) => total + file.size, 0)
  const shown = files.slice(0, limit)
  const rest = files.slice(limit)
  const width = Math.max(4, ...shown.map((file) => file.path.length))
  const row = (name: string, size: string, gzip: string) =>
    `  ${name.padEnd(width)}  ${size.padStart(10)}  ${gzip.padStart(10)}`

  const lines = [row('File', 'Size', 'Gzip')]
  for (const file of shown) {
    lines.push(row(file.path, kb(file.size), file.gzip === null ? '-' : kb(file.gzip)))
  }
  if (rest.length > 0) lines.push(`  and ${rest.length} smaller files (${kb(sum(rest))})`)
  lines.push(`  Total: ${files.length} files, ${kb(sum(files))}`)
  return lines.join('\n')
}

export async function buildCommand(options: BuildOptions) {
  console.log(chalk.bold.cyan('⚒️  Building for Production\n'))

  const spinner = ora('Building theme...').start()

  try {
    await execa('vite', ['build'], { stdio: 'inherit' })

    spinner.succeed(chalk.green('Build complete!'))

    console.log()
    console.log(chalk.cyan('📦 Output:') + ' dist/')
    console.log(chalk.dim('  Ready for production deployment'))
    if (options.analyze) {
      console.log()
      console.log(chalk.cyan('📊 What is in dist/:'))
      console.log(formatDistReport(await measureDist(path.resolve('dist'))))
    }
    console.log()
  } catch (error) {
    spinner.fail('Build failed')
    console.error(error)
    process.exit(1)
  }
}
