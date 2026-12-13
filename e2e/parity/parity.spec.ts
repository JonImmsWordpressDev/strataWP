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
  TEMPLATE_PARITY_ELEMENTS,
  collectInvalidBlocks,
  collectStyles,
  compareSnapshots,
  countChecked,
  parseSeedOutput,
  recordParityResult,
  validityMismatches,
  waitForAnimations,
  waitForFonts,
} from '@stratawp/testing/parity'
import type { ParityElement, SeedOutput, StyleSnapshot } from '@stratawp/testing/parity'
import { openPostEditor, openSiteEditor } from '@stratawp/testing/playwright'

const SEED_FILE = fileURLToPath(new URL('./.seeded.txt', import.meta.url))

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
  side: 'front' | 'editor',
  elements: readonly ParityElement[]
): Promise<StyleSnapshot> {
  await target.evaluate(waitForFonts)
  // Theme transitions (for example on font-size) can still be running after
  // the editor mounts blocks; read styles once they have settled.
  await target.evaluate(waitForAnimations, 2000)
  return target.evaluate(collectStyles, { scope, side, elements: [...elements] })
}

/** Compares, records the result for the report, attaches mismatches and fails only in strict mode. */
async function compareAndRecord(
  name: string,
  front: StyleSnapshot,
  editor: StyleSnapshot,
  invalid: string[]
): Promise<void> {
  const mismatches = [
    ...compareSnapshots(name, front, editor),
    ...validityMismatches(name, invalid),
  ]
  const info = test.info()
  const outputDir = String(info.config.metadata.parityOutputDir ?? 'parity-results')
  await recordParityResult(outputDir, {
    page: name,
    checked: countChecked(front, editor) + 1,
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
    await page.goto(seeded.url, { waitUntil: 'load' })
    const front = await snapshot(page, FRONT_SCOPE, 'front', PARITY_ELEMENTS)

    const canvas = await openPostEditor(page, seeded.id)
    const editor = await snapshot(canvas, EDITOR_SCOPE, 'editor', PARITY_ELEMENTS)

    const invalid = await page.evaluate(collectInvalidBlocks)

    await compareAndRecord(seeded.pattern, front, editor, invalid)
  })
}

const templates: { slug: string; url: string | undefined }[] = [
  { slug: 'page', url: seed.pages[0]?.url },
  { slug: 'single', url: '/?p=1' },
  { slug: seed.frontTemplate, url: '/' },
]

// Template tests compare only the chrome (root, header, footer): the front
// end shows real post content where the Site Editor shows a placeholder.
for (const template of templates) {
  const name = `template: ${template.slug}`
  test(name, async ({ page }) => {
    test.skip(!template.url, 'No seeded page to render the page template')
    await page.goto(template.url as string, { waitUntil: 'load' })
    const front = await snapshot(page, FRONT_TEMPLATE_SCOPE, 'front', TEMPLATE_PARITY_ELEMENTS)

    const canvas = await openSiteEditor(page, {
      postType: 'wp_template',
      postId: `${seed.stylesheet}//${template.slug}`,
    })
    const editor = await snapshot(canvas, EDITOR_TEMPLATE_SCOPE, 'editor', TEMPLATE_PARITY_ELEMENTS)

    const invalid = await page.evaluate(collectInvalidBlocks)

    await compareAndRecord(name, front, editor, invalid)
  })
}
