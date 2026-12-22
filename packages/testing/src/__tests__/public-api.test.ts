// @vitest-environment node
/**
 * The package's public API (#286): what each entry point exports, and that the
 * API page in docs/api/testing.md names every export. The names come from the
 * TypeScript checker, so values and types are both covered, and a name the
 * package re-exports from a dependency is pinned by its source module only.
 */

import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, join, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

const PACKAGE_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const SRC_DIR = join(PACKAGE_DIR, 'src') + sep

interface Surface {
  values: string[]
  types: string[]
  /** Dependencies whose exports this entry re-exports, by module specifier. */
  reexports: string[]
}

const BLOCK_TESTING: Surface = {
  values: [
    'clearWordPressMocks',
    'createMockAttributes',
    'createMockBlockContext',
    'mockWordPressApiFetch',
    'mockWordPressBlockEditor',
    'mockWordPressBlocks',
    'mockWordPressComponents',
    'mockWordPressData',
    'mockWordPressElement',
    'mockWordPressi18n',
    'renderBlockEdit',
    'renderBlockSave',
    'setupCustomMatchers',
    'setupWordPressMocks',
    'testBlockAttributes',
    'testBlockRegistration',
    'testBlockSaveOutput',
    'toBeRegisteredBlock',
    'toBeValidBlockMarkup',
    'toBeValidWordPressBlock',
    'toHaveBlockAttributes',
    'toHaveBlockClass',
    'waitForBlockRender',
  ],
  types: ['BlockConfiguration'],
  reexports: [],
}

const ENTRIES: Record<string, { file: string; surface: Surface }> = {
  '@stratawp/testing': {
    file: 'src/index.ts',
    surface: { ...BLOCK_TESTING, reexports: ['@testing-library/react'] },
  },
  '@stratawp/testing/vitest': {
    file: 'src/vitest.ts',
    surface: {
      ...BLOCK_TESTING,
      reexports: ['@testing-library/react', '@testing-library/user-event', 'vitest'],
    },
  },
  '@stratawp/testing/setup': {
    file: 'src/setup.ts',
    surface: { values: [], types: [], reexports: [] },
  },
  '@stratawp/testing/playwright': {
    file: 'src/playwright.ts',
    surface: {
      values: [
        'EDITOR_READY_TIMEOUT',
        'WCAG_AA_TAGS',
        'blockExists',
        'deleteBlock',
        'dismissEditorModals',
        'editorCanvas',
        'getBlock',
        'getBlockCount',
        'getSelectedBlock',
        'goToWPAdmin',
        'insertBlock',
        'isLoggedIn',
        'makeAxeBuilder',
        'moveBlockDown',
        'moveBlockUp',
        'openBlockEditor',
        'openPostEditor',
        'openSiteEditor',
        'patternsResolved',
        'postEditorUrl',
        'previewPost',
        'publishPost',
        'saveDraft',
        'selectBlock',
        'setupConsoleErrorTracking',
        'siteEditorUrl',
        'stylesheetsLoaded',
        'takeA11yScreenshot',
        'typeInBlock',
        'updateBlockAttribute',
        'waitForWPAdmin',
        'wpLogin',
        'wpLogout',
      ],
      types: [],
      reexports: ['@playwright/test'],
    },
  },
  '@stratawp/testing/config': {
    file: 'src/config.ts',
    surface: {
      values: ['PARITY_VIEWPORT', 'createParityConfig', 'createSmokeConfig', 'createVisualConfig'],
      types: ['ParityConfigOptions', 'SmokeBrowser', 'SmokeConfigOptions', 'VisualConfigOptions'],
      reexports: [],
    },
  },
  '@stratawp/testing/parity': {
    file: 'src/parity/index.ts',
    surface: {
      values: [
        'EDITOR_SCOPE',
        'EDITOR_TEMPLATE_SCOPE',
        'FRONT_SCOPE',
        'FRONT_TEMPLATE_SCOPE',
        'PARITY_ELEMENTS',
        'TEMPLATE_PARITY_ELEMENTS',
        'buildReport',
        'collectInvalidBlocks',
        'collectStyles',
        'compareSnapshots',
        'countChecked',
        'normalizeValue',
        'parseSeedOutput',
        'recordParityResult',
        'renderSummary',
        'validityMismatches',
        'waitForAnimations',
        'waitForFonts',
      ],
      types: [
        'Mismatch',
        'ParityElement',
        'ParityPageResult',
        'ParityProperty',
        'ParityReport',
        'SeedOutput',
        'SeededPage',
        'StyleSnapshot',
      ],
      reexports: [],
    },
  },
  '@stratawp/testing/screenshots': {
    file: 'src/screenshots.ts',
    surface: {
      values: [
        'DEFAULT_BASE_URL',
        'DEFAULT_OUT_DIR',
        'DEFAULT_ROUTES',
        'DEFAULT_WIDTHS',
        'ScreenshotOptionsError',
        'USAGE',
        'capturePages',
        'launchChromium',
        'normalizeBaseUrl',
        'parseArgs',
        'parseList',
        'parseRoutes',
        'parseWidths',
        'planShots',
        'readScreenshotConfig',
        'resolveCaptureOptions',
        'routeSlug',
        'runScreenshotsCli',
        'viewportFor',
        'writeShots',
      ],
      types: [
        'BrowserLike',
        'CaptureDeps',
        'CaptureFailure',
        'CaptureInput',
        'CaptureOptions',
        'CaptureResult',
        'ContextLike',
        'PageLike',
        'PlannedShot',
        'RunDeps',
        'RunIo',
        'Shot',
      ],
      reexports: [],
    },
  },
}

const read = (relative: string) => readFileSync(join(PACKAGE_DIR, relative), 'utf8')

/** Module specifiers of `export ... from '<dependency>'` statements (not relative paths). */
function reexportedModules(file: string): string[] {
  const source = ts.createSourceFile(file, read(file), ts.ScriptTarget.Latest)
  const modules = new Set<string>()
  for (const statement of source.statements) {
    if (
      ts.isExportDeclaration(statement) &&
      statement.moduleSpecifier &&
      ts.isStringLiteral(statement.moduleSpecifier) &&
      !statement.moduleSpecifier.text.startsWith('.')
    ) {
      modules.add(statement.moduleSpecifier.text)
    }
  }
  return [...modules].sort()
}

/** The package's own exports of every entry, split into values and types. */
function ownExports(): Record<string, Omit<Surface, 'reexports'>> {
  const files = Object.values(ENTRIES).map(({ file }) => join(PACKAGE_DIR, file))
  const config = ts.getParsedCommandLineOfConfigFile(
    join(PACKAGE_DIR, 'tsconfig.json'),
    undefined,
    {
      ...ts.sys,
      onUnRecoverableConfigFileDiagnostic: (diagnostic) => {
        throw new Error(ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n'))
      },
    }
  )
  const program = ts.createProgram(files, { ...config?.options, noEmit: true })
  const checker = program.getTypeChecker()
  const result: Record<string, Omit<Surface, 'reexports'>> = {}

  for (const [name, { file }] of Object.entries(ENTRIES)) {
    const source = program.getSourceFile(join(PACKAGE_DIR, file))
    if (!source) throw new Error(`${file} is not in the program`)
    const module = checker.getSymbolAtLocation(source)
    const values: string[] = []
    const types: string[] = []
    for (const exported of module ? checker.getExportsOfModule(module) : []) {
      const target =
        exported.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(exported) : exported
      const declaredIn = target.declarations?.[0]?.getSourceFile().fileName ?? ''
      if (!declaredIn.startsWith(SRC_DIR)) continue
      ;(target.flags & ts.SymbolFlags.Value ? values : types).push(exported.name)
    }
    result[name] = { values: values.sort(), types: types.sort() }
  }
  return result
}

describe('public API', () => {
  const own = ownExports()

  it('package.json exports exactly the documented entry points', () => {
    const exportsMap = JSON.parse(read('package.json')).exports as Record<string, unknown>
    const subpaths = Object.keys(exportsMap).map((key) =>
      key === '.' ? '@stratawp/testing' : `@stratawp/testing/${key.slice(2)}`
    )
    expect(subpaths.sort()).toEqual(Object.keys(ENTRIES).sort())
  })

  it.each(Object.keys(ENTRIES))('%s exports exactly the documented names', (entry) => {
    const { file, surface } = ENTRIES[entry]!
    expect(own[entry]).toEqual({ values: surface.values, types: surface.types })
    expect(reexportedModules(file)).toEqual(surface.reexports)
  })

  it('docs/api/testing.md names every entry point, export and re-exported module', () => {
    const page = read('../../docs/api/testing.md')
    for (const [entry, { surface }] of Object.entries(ENTRIES)) {
      expect(page, entry).toContain(`\`${entry}\``)
      for (const name of [...surface.values, ...surface.types, ...surface.reexports]) {
        expect(page, `${entry}: ${name}`).toMatch(new RegExp(`\`${name}[\`(<]`))
      }
    }
    expect(page).toContain('`stratawp-screenshots`')
  })
})
