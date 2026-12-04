// Copy the theme's built design tokens (theme.json -> dist/tokens.css) into
// app/tokens.css, so the frontend uses the same palette, type and spacing as
// the editor. Build the theme first (`pnpm build` in the theme directory).
import { copyFile, access } from 'node:fs/promises'
import { resolve } from 'node:path'

const themeDir = resolve(process.env.STRATAWP_THEME_DIR ?? '__THEME_DIR__')
const source = resolve(themeDir, 'dist', 'tokens.css')
const target = resolve('app', 'tokens.css')

try {
  await access(source)
} catch {
  console.error(
    `No tokens at ${source}. Run \`pnpm build\` in the theme first, or set STRATAWP_THEME_DIR.`
  )
  process.exit(1)
}

await copyFile(source, target)
console.log(`Copied ${source} -> ${target}`)
