import {
  CORE_BLOCKS,
  allowedAttributes,
  closest,
  isDynamic,
  parseBlockMarkup,
  typeProblem,
  type AttributeSchema,
  type BlockDefinition,
} from '../blocks'
import { lineOf, phpOnly } from '../php'
import type { Rule, RuleResult, ThemeContext } from '../types'

const MARKUP = /^(?:templates\/.+\.html|parts\/.+\.html|patterns\/.+\.php)$/
const BLOCK_JSON = /(?:^|\/)block\.json$/
const REGISTER = /\bregister_block_type\s*\(\s*(['"])([a-z][a-z0-9_-]*\/[a-z][a-z0-9_-]*)\1/g

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

function schemaOf(raw: unknown): AttributeSchema {
  if (!isObject(raw)) return {}
  const schema: AttributeSchema = {}
  if (typeof raw.type === 'string' || Array.isArray(raw.type)) schema.type = raw.type as string
  if (Array.isArray(raw.enum)) schema.enum = raw.enum
  if (typeof raw.source === 'string') schema.source = raw.source
  return schema
}

interface ThemeBlocks {
  /** Blocks the theme defines; `null` for one registered in PHP without a block.json. */
  blocks: Map<string, BlockDefinition | null>
  namespaces: Set<string>
}

/** The theme's own blocks: every block.json, and names passed to register_block_type(). */
export function themeBlocks(ctx: ThemeContext): ThemeBlocks {
  const blocks = new Map<string, BlockDefinition | null>()

  for (const file of ctx.files.filter((f) => BLOCK_JSON.test(f))) {
    let json: unknown
    try {
      json = JSON.parse(ctx.read(file) ?? '')
    } catch {
      continue
    }
    if (!isObject(json) || typeof json.name !== 'string') continue
    const attributes = isObject(json.attributes)
      ? Object.fromEntries(Object.entries(json.attributes).map(([k, v]) => [k, schemaOf(v)]))
      : {}
    blocks.set(json.name, {
      attributes,
      supports: isObject(json.supports) ? json.supports : {},
    })
  }

  for (const file of ctx.files.filter((f) => f.endsWith('.php'))) {
    for (const match of phpOnly(ctx.read(file) ?? '').matchAll(REGISTER)) {
      const name = match[2] as string
      if (!blocks.has(name)) blocks.set(name, null)
    }
  }

  const namespaces = new Set([...blocks.keys()].map((name) => name.split('/')[0] as string))
  if (ctx.textDomain) namespaces.add(ctx.textDomain)
  return { blocks, namespaces }
}

const shortName = (name: string): string => name.slice(name.indexOf('/') + 1)

function unknownBlock(name: string, theme: ThemeBlocks): string {
  const isCore = name.startsWith('core/')
  const candidates = isCore
    ? Object.keys(CORE_BLOCKS.blocks)
    : [...theme.blocks.keys()].filter((n) => n.split('/')[0] === name.split('/')[0])
  let suggestion = closest(name, candidates)
  // `wp:hero` for the theme's `my-theme/hero`: the namespace was left out.
  if (!suggestion && isCore) {
    suggestion = [...theme.blocks.keys()].find((n) => shortName(n) === shortName(name))
  }
  const where = isCore
    ? `not a core block in ${CORE_BLOCKS.source} ${CORE_BLOCKS.version}`
    : 'not defined by this theme'
  return `Unknown block "${name}": ${where}${suggestion ? ` (did you mean "${suggestion}"?)` : ''}`
}

function checkAttributes(
  source: string,
  name: string,
  definition: BlockDefinition,
  attributes: Record<string, unknown>,
  from: number
): RuleResult[] {
  const allowed = allowedAttributes(definition)
  const findings: RuleResult[] = []

  for (const [key, value] of Object.entries(attributes)) {
    const at = source.indexOf(`"${key}"`, from)
    const line = lineOf(source, at === -1 ? from : at)
    const schema = allowed[key]
    const older = definition.deprecated?.[key]

    if (!schema && !older) {
      if (isDynamic(key)) continue
      const suggestion = closest(key, Object.keys(allowed))
      findings.push({
        message: `${name}: unknown attribute "${key}"${suggestion ? ` (did you mean "${suggestion}"?)` : ''}; WordPress drops it when the block is parsed`,
        line,
        severity: 'warning',
      })
      continue
    }
    if (isDynamic(value)) continue

    if (schema?.source) {
      findings.push({
        message: `${name}: attribute "${key}" is read from the block's HTML (source "${schema.source}"), so its value in the comment is ignored`,
        line,
        severity: 'info',
      })
      continue
    }

    // A value in an older block version's format is migrated, not discarded.
    if (older && typeProblem(value, older) === undefined) continue
    const problem = typeProblem(value, schema ?? (older as AttributeSchema))
    if (problem) {
      findings.push({
        message: `${name}: attribute "${key}" ${problem}; WordPress discards the value`,
        line,
        severity: 'error',
      })
    }
  }
  return findings
}

export const THEME_015: Rule = {
  id: 'THEME-015',
  description:
    'block markup in templates, parts and patterns uses known blocks and valid attributes',
  severity: 'error',
  appliesTo: ['block', 'hybrid'],
  check(ctx) {
    const files = ctx.files.filter((f) => MARKUP.test(f))
    if (files.length === 0) return []
    const theme = themeBlocks(ctx)
    const findings: RuleResult[] = []

    for (const file of files) {
      const source = ctx.read(file) ?? ''
      const { blocks, malformed } = parseBlockMarkup(source, file.endsWith('.php'))
      const thirdParty = new Set<string>()
      const infos = new Set<string>()

      for (const comment of malformed) {
        findings.push({
          message: `"${comment.text}" is not a valid block comment, so WordPress keeps it as HTML (block names are lowercase, and "-->" needs a space before it)`,
          file,
          line: lineOf(source, comment.index),
          severity: 'error',
        })
      }

      for (const block of blocks) {
        const line = lineOf(source, block.index)
        if (block.parseError) {
          findings.push({
            message: `${block.name}: attributes are not valid JSON (${block.parseError}); WordPress parses the block with no attributes`,
            file,
            line,
            severity: 'error',
          })
        }

        const namespace = block.name.split('/')[0] as string
        let definition: BlockDefinition | null | undefined
        if (namespace === 'core') {
          definition = CORE_BLOCKS.blocks[block.name]
        } else if (theme.namespaces.has(namespace)) {
          definition = theme.blocks.get(block.name)
        } else {
          if (!thirdParty.has(block.name)) {
            thirdParty.add(block.name)
            findings.push({
              message: `${block.name} is not a core or theme block, so it is not checked; it needs the plugin that registers it`,
              file,
              line,
              severity: 'info',
            })
          }
          continue
        }

        if (definition === undefined) {
          findings.push({ message: unknownBlock(block.name, theme), file, line, severity: 'error' })
          continue
        }
        if (definition === null || !block.attributes) continue

        for (const finding of checkAttributes(
          source,
          block.name,
          definition,
          block.attributes,
          block.attributesIndex ?? block.index
        )) {
          // Infos are reported once per file, at the first occurrence.
          if (finding.severity === 'info') {
            if (infos.has(finding.message)) continue
            infos.add(finding.message)
          }
          findings.push({ ...finding, file })
        }
      }
    }
    return findings
  },
}
