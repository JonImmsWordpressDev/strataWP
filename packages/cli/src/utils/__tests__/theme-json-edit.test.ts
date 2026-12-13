import { describe, expect, it } from 'vitest'
import { registerCustomTemplate, setTopLevelValue } from '../theme-json-edit'

const FIXTURE = `{
    "version": 3,
    "settings": {
        "layout": { "contentSize": "800px" }
    },
    "customTemplates": [
        { "name": "old", "title": "Old" }
    ],
    "styles": {}
}
`

describe('setTopLevelValue', () => {
  it('replaces only the key value, in the file indentation', () => {
    const out = setTopLevelValue(FIXTURE, 'customTemplates', [{ name: 'a', title: 'A' }])
    const before = FIXTURE.split('\n')
    const after = out.split('\n')
    expect(after[0]).toBe(before[0])
    expect(after.slice(0, 5)).toEqual(before.slice(0, 5))
    expect(after.slice(-3)).toEqual(before.slice(-3))
    expect(JSON.parse(out).customTemplates).toEqual([{ name: 'a', title: 'A' }])
    expect(out).toContain('    "customTemplates": [\n        {\n')
  })

  it('appends the key when missing', () => {
    const out = setTopLevelValue('{\n  "version": 3\n}\n', 'customTemplates', [])
    expect(JSON.parse(out)).toEqual({ version: 3, customTemplates: [] })
    expect(out.startsWith('{\n  "version": 3,\n  "customTemplates": []\n}')).toBe(true)
  })

  it('throws on non-object JSON', () => {
    expect(() => setTopLevelValue('[]', 'a', 1)).toThrow('theme.json must contain a JSON object')
  })
})

describe('registerCustomTemplate', () => {
  it('adds an entry', () => {
    const out = registerCustomTemplate('{\n  "version": 3\n}\n', {
      name: 'landing',
      title: 'Landing',
    })
    expect(JSON.parse(out).customTemplates).toEqual([{ name: 'landing', title: 'Landing' }])
  })

  it('replaces an entry with the same name in place', () => {
    const first = registerCustomTemplate('{\n  "version": 3\n}\n', {
      name: 'landing',
      title: 'Landing',
    })
    const withOther = registerCustomTemplate(first, { name: 'z', title: 'Z' })
    const out = registerCustomTemplate(withOther, { name: 'landing', title: 'Landing page' })
    expect(JSON.parse(out).customTemplates).toEqual([
      { name: 'landing', title: 'Landing page' },
      { name: 'z', title: 'Z' },
    ])
  })
})
