import { describe, expect, it, vi } from 'vitest'
import { decideResolutions } from '../decide'
import type { Ask, Asker } from '../decide'
import type { BakePlan, PlanItem } from '../plan'
import type { Classification, ItemKind } from '../types'

function mk(
  key: string,
  status: Classification['status'],
  basis: Classification['basis'] = 'manifest',
  kind: ItemKind = 'template'
): PlanItem {
  return {
    key,
    kind,
    slug: key,
    file: kind === 'styles' ? 'theme.json' : `templates/${key}.html`,
    classification: {
      status,
      basis,
      suggested: basis === 'first-contact' && (status === 'bake' || status === 'clear'),
      reason: 'because',
    },
    dbModifiedGmt: '2026-12-13T00:00:00Z',
    fileCommittedAt: null,
    references: [],
    origin: null,
    plugin: null,
  }
}

const plan = (...items: PlanItem[]): BakePlan => ({
  environment: 'local',
  theme: 't',
  site: {} as BakePlan['site'],
  items,
  notBaked: [],
  patterns: [],
  otherThemes: [],
  openMenus: [],
  openFlags: [],
  driftCount: 0,
  warnings: [],
  fonts: { needed: [], unused: [] },
  styleVariation: null,
})

function scripted(...answers: Array<Awaited<ReturnType<Asker>> | Error>) {
  const asked: Ask[] = []
  const ask: Asker = async (q) => {
    asked.push(q)
    const a = answers.shift()
    if (a instanceof Error) throw a
    return a as Awaited<ReturnType<Asker>>
  }
  return { ask, asked }
}

const base = () => ({
  yesToSafe: false,
  acceptSuggested: false,
  interactive: true,
  showBoth: vi.fn(async () => {}),
})

describe('decideResolutions', () => {
  it('applies safe items with yesToSafe and asks nothing', async () => {
    const { ask, asked } = scripted()
    const r = await decideResolutions(
      plan(mk('a', 'bake'), mk('b', 'clear')),
      { ...base(), yesToSafe: true },
      ask
    )
    expect(asked).toHaveLength(0)
    expect([...r.decisions]).toEqual([
      ['a', 'bake'],
      ['b', 'clear'],
    ])
    expect(r.unresolved).toEqual([])
  })

  it('asks once for a safe item without yesToSafe; yes applies, no skips', async () => {
    const { ask, asked } = scripted(true, false)
    const r = await decideResolutions(plan(mk('a', 'bake'), mk('b', 'clear')), base(), ask)
    expect(asked.map((q) => q.kind)).toEqual(['confirm', 'confirm'])
    expect(r.decisions.get('a')).toBe('bake')
    expect(r.decisions.get('b')).toBe('skip')
  })

  it('applies a suggestion with acceptSuggested and asks nothing', async () => {
    const { ask, asked } = scripted()
    const r = await decideResolutions(
      plan(mk('a', 'bake', 'first-contact')),
      { ...base(), acceptSuggested: true },
      ask
    )
    expect(asked).toHaveLength(0)
    expect(r.decisions.get('a')).toBe('bake')
  })

  it('always asks for a suggestion without acceptSuggested, even with yesToSafe', async () => {
    const { ask, asked } = scripted(false)
    const r = await decideResolutions(
      plan(mk('a', 'clear', 'first-contact')),
      { ...base(), yesToSafe: true },
      ask
    )
    expect(asked).toHaveLength(1)
    expect(asked[0].message).toContain('templates/a.html: because. Suggested: clear. Apply?')
    expect(r.decisions.get('a')).toBe('skip')
  })

  it('does not let acceptSuggested cover a safe manifest item', async () => {
    const { ask, asked } = scripted(true)
    await decideResolutions(plan(mk('a', 'bake')), { ...base(), acceptSuggested: true }, ask)
    expect(asked).toHaveLength(1)
  })

  it('loops a conflict through show then decides', async () => {
    const { ask, asked } = scripted('show', 'clear')
    const o = base()
    const it1 = mk('a', 'conflict')
    const r = await decideResolutions(plan(it1), o, ask)
    expect(o.showBoth).toHaveBeenCalledTimes(1)
    expect(o.showBoth).toHaveBeenCalledWith(it1)
    expect(asked.map((q) => q.kind)).toEqual(['conflict', 'conflict'])
    expect(r.decisions.get('a')).toBe('clear')
  })

  it('conflicts ignore yesToSafe and acceptSuggested', async () => {
    const { ask, asked } = scripted('skip')
    const r = await decideResolutions(
      plan(mk('a', 'conflict', 'first-contact')),
      { ...base(), yesToSafe: true, acceptSuggested: true },
      ask
    )
    expect(asked).toHaveLength(1)
    expect(r.decisions.get('a')).toBe('skip')
  })

  it('caps show at 10 and leaves the item unresolved, then carries on', async () => {
    const answers = [...Array(10).fill('show'), true]
    const { ask, asked } = scripted(...answers)
    const o = base()
    const r = await decideResolutions(plan(mk('a', 'conflict'), mk('b', 'bake')), o, ask)
    expect(o.showBoth).toHaveBeenCalledTimes(10)
    expect(asked.filter((q) => q.item.key === 'a')).toHaveLength(10)
    expect(r.unresolved).toEqual(['a'])
    expect(r.decisions.has('a')).toBe(false)
    expect(r.decisions.get('b')).toBe('bake')
  })

  it('non-interactive: conflicts and uncovered suggestions are unresolved, nothing asked', async () => {
    const { ask, asked } = scripted()
    const r = await decideResolutions(
      plan(mk('c', 'conflict'), mk('s', 'bake', 'first-contact'), mk('m', 'bake')),
      { ...base(), interactive: false },
      ask
    )
    expect(asked).toHaveLength(0)
    expect(r.unresolved).toEqual(['c', 's', 'm'])
    expect(r.decisions.size).toBe(0)
  })

  it('non-interactive: flags still cover safe items and suggestions', async () => {
    const { ask, asked } = scripted()
    const r = await decideResolutions(
      plan(mk('s', 'bake', 'first-contact'), mk('m', 'clear')),
      { ...base(), interactive: false, yesToSafe: true, acceptSuggested: true },
      ask
    )
    expect(asked).toHaveLength(0)
    expect(r.unresolved).toEqual([])
    expect(r.decisions.size).toBe(2)
  })

  it('never asks about in-step or skipped items', async () => {
    const { ask, asked } = scripted()
    const r = await decideResolutions(
      plan(mk('a', 'in-step'), mk('b', 'skipped'), mk('s', 'in-step', 'equal', 'styles')),
      base(),
      ask
    )
    expect(asked).toHaveLength(0)
    expect(r.decisions.size).toBe(0)
    expect(r.unresolved).toEqual([])
  })

  it('decides the styles item like templates and parts', async () => {
    const safe = await decideResolutions(
      plan(mk('styles', 'bake', 'manifest', 'styles')),
      { ...base(), yesToSafe: true },
      scripted().ask
    )
    expect([...safe.decisions]).toEqual([['styles', 'bake']])

    const suggested = scripted(true)
    const r = await decideResolutions(
      plan(mk('styles', 'clear', 'first-contact', 'styles')),
      { ...base(), yesToSafe: true },
      suggested.ask
    )
    expect(suggested.asked).toHaveLength(1)
    expect(suggested.asked[0]).toMatchObject({ kind: 'confirm' })
    expect(suggested.asked[0].message).toContain('theme.json')
    expect(suggested.asked[0].message).toContain('Suggested: clear')
    expect([...r.decisions]).toEqual([['styles', 'clear']])

    const conflict = scripted('clear')
    const c = await decideResolutions(
      plan(mk('styles', 'conflict', 'manifest', 'styles')),
      base(),
      conflict.ask
    )
    expect(conflict.asked[0]).toMatchObject({ kind: 'conflict' })
    expect([...c.decisions]).toEqual([['styles', 'clear']])

    const offline = await decideResolutions(
      plan(mk('styles', 'bake', 'first-contact', 'styles')),
      { ...base(), interactive: false, yesToSafe: true },
      scripted().ask
    )
    expect(offline.unresolved).toEqual(['styles'])
  })

  it('stops when the asker throws: earlier decisions kept, rest unresolved', async () => {
    const { ask, asked } = scripted(true, new Error('boom'))
    const r = await decideResolutions(
      plan(mk('a', 'bake'), mk('b', 'bake'), mk('c', 'conflict'), mk('d', 'in-step')),
      base(),
      ask
    )
    expect(asked).toHaveLength(2)
    expect([...r.decisions]).toEqual([['a', 'bake']])
    expect(r.unresolved).toEqual(['b', 'c'])
    expect(r.stopped).toBe(true)
  })

  it('stopped is false when nothing aborted, even with unresolved items', async () => {
    const r = await decideResolutions(
      plan(mk('a', 'conflict')),
      { ...base(), interactive: false },
      scripted().ask
    )
    expect(r.unresolved).toEqual(['a'])
    expect(r.stopped).toBe(false)
  })

  it('stops on an undefined answer (Ctrl-C) or an answer of the wrong shape', async () => {
    const u = await decideResolutions(
      plan(mk('a', 'bake'), mk('b', 'bake')),
      base(),
      scripted(undefined as unknown as boolean).ask
    )
    expect(u.decisions.size).toBe(0)
    expect(u.unresolved).toEqual(['a', 'b'])

    const w = await decideResolutions(
      plan(mk('a', 'conflict'), mk('b', 'bake')),
      base(),
      scripted(true).ask
    )
    expect(w.unresolved).toEqual(['a', 'b'])

    const x = await decideResolutions(plan(mk('a', 'bake')), base(), scripted('show').ask)
    expect(x.unresolved).toEqual(['a'])
  })

  it('decides in plan order', async () => {
    const { ask } = scripted('bake', true)
    const r = await decideResolutions(plan(mk('z', 'conflict'), mk('a', 'bake')), base(), ask)
    expect([...r.decisions.keys()]).toEqual(['z', 'a'])
  })
})
