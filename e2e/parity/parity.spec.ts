import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { expect, test } from '@playwright/test'
import type { Frame, Page } from '@playwright/test'
import {
  EDITOR_SCOPE,
  EDITOR_TEMPLATE_SCOPE,
  FRONT_SCOPE,
  FRONT_TEMPLATE_SCOPE,
  PARITY_ELEMENTS,
  collectStyles,
  compareSnapshots,
  countChecked,
  parseSeedOutput,
  recordParityResult,
  waitForFonts,
} from '@stratawp/testing/parity'
import type { SeedOutput, StyleSnapshot } from '@stratawp/testing/parity'
import { openPostEditor, openSiteEditor } from '@stratawp/testing/playwright'

const SEED_FILE = fileURLToPath(new URL('./.seeded.txt', import.meta.url))
const ELEMENTS = [...PARITY_ELEMENTS]

function readSeed(): SeedOutput {
  let stdout: string
  try {
    stdout = readFileSync(SEED_FILE, 'utf8')
  } catch {
    throw new Error(`Parity seed output not found at ${SEED_FILE}. Run \`pnpm parity:seed\` first.`)
  }
  return parseSeedOutput(stdout)
}

async function snapshot(
  target: Page | Frame,
  scope: string[],
  side: 'front' | 'editor'
): Promise<StyleSnapshot> {
  await target.evaluate(waitForFonts)
  return target.evaluate(collectStyles, { scope, side, elements: ELEMENTS })
}

/** Compares, records the result for the report, attaches mismatches and fails only in strict mode. */
async function compareAndRecord(
  name: string,
  front: StyleSnapshot,
  editor: StyleSnapshot
): Promise<void> {
  const mismatches = compareSnapshots(name, front, editor)
  const info = test.info()
  const outputDir = String(info.config.metadata.parityOutputDir ?? 'parity-results')
  await recordParityResult(outputDir, {
    page: name,
    checked: countChecked(front, editor),
    mismatches,
  })
  await info.attach('mismatches', {
    body: JSON.stringify(mismatches, null, 2),
    contentType: 'application/json',
  })
  if (process.env.STRATAWP_PARITY_STRICT === '1') {
    expect(mismatches).toEqual([])
  }
}

const seed = readSeed()

for (const seeded of seed.pages) {
  test(seeded.pattern, async ({ page }) => {
    await page.goto(seeded.url, { waitUntil: 'domcontentloaded' })
    const front = await snapshot(page, FRONT_SCOPE, 'front')

    const canvas = await openPostEditor(page, seeded.id)
    const editor = await snapshot(canvas, EDITOR_SCOPE, 'editor')

    await compareAndRecord(seeded.pattern, front, editor)
  })
}

const templates: { slug: string; url: string | undefined }[] = [
  { slug: 'page', url: seed.pages[0]?.url },
  { slug: 'single', url: '/?p=1' },
  { slug: seed.frontTemplate, url: '/' },
]

for (const template of templates) {
  const name = `template: ${template.slug}`
  test(name, async ({ page }) => {
    test.skip(!template.url, 'No seeded page to render the page template')
    await page.goto(template.url as string, { waitUntil: 'domcontentloaded' })
    const front = await snapshot(page, FRONT_TEMPLATE_SCOPE, 'front')

    const canvas = await openSiteEditor(page, {
      postType: 'wp_template',
      postId: `${seed.stylesheet}//${template.slug}`,
    })
    const editor = await snapshot(canvas, EDITOR_TEMPLATE_SCOPE, 'editor')

    await compareAndRecord(name, front, editor)
  })
}
