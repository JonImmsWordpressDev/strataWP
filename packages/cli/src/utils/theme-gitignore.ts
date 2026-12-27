import fs from 'fs-extra'
import path from 'path'

/**
 * The .gitignore every scaffolded theme gets. npm drops files named .gitignore
 * from packed tarballs, so it is written by create rather than shipped in the templates.
 */
export const THEME_GITIGNORE = `# Secrets and environment config
.env
.env.*
!.env.example
.stratawp-deploy.json
.stratawp-sync.json

# Database dumps and deploy backups
.stratawp-snapshots/
.stratawp-backups/
.stratawp-bake-staging/

# Local StrataWP state (beta notices shown, screenshots)
.stratawp/

# Dependencies and build output
node_modules/
dist/
bundle/
*.zip

# Playwright output
test-results/
playwright-report/

# Composer packages, except the vendored StrataWP core the theme boots from
/vendor/*
!/vendor/stratawp/
/vendor/stratawp/*
!/vendor/stratawp/core/

.DS_Store
`

/** Write the theme's .gitignore, keeping one that already exists. */
export async function writeThemeGitignore(themePath: string): Promise<void> {
  const file = path.join(themePath, '.gitignore')
  if (await fs.pathExists(file)) return
  await fs.writeFile(file, THEME_GITIGNORE)
}
