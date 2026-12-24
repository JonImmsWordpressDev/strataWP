import { check } from 'prettier'
import { describe, expect, it } from 'vitest'
import {
  registerCustomTemplate,
  setNamedEntry,
  setTopLevelValue,
  setValueAtPath,
} from '../theme-json-edit'

describe('setValueAtPath', () => {
  const NESTED = `{
  "version": 3,
  "settings": {
    "color": {
      "palette": [],
      "custom": false
    },
    "empty": {}
  }
}
`

  it('replaces a nested value at its own indentation and keeps every other byte', () => {
    const out = setValueAtPath(NESTED, ['settings', 'color', 'palette'], [{ slug: 'a' }])
    expect(out).toBe(
      NESTED.replace(
        '"palette": []',
        '"palette": [\n        {\n          "slug": "a"\n        }\n      ]'
      )
    )
  })

  it('appends a missing key as the last member of its parent', () => {
    const out = setValueAtPath(NESTED, ['settings', 'color', 'gradients'], [])
    expect(out).toContain('"custom": false,\n      "gradients": []\n    },')
    expect(JSON.parse(out).settings.color).toEqual({ palette: [], custom: false, gradients: [] })
  })

  it('creates missing objects along the path', () => {
    const out = setValueAtPath(NESTED, ['settings', 'spacing', 'spacingSizes'], [])
    expect(out).toContain('"empty": {},\n    "spacing": {\n      "spacingSizes": []\n    }\n  }')
  })

  it('fills an empty object', () => {
    const out = setValueAtPath(NESTED, ['settings', 'empty', 'a'], 1)
    expect(out).toContain('"empty": {\n      "a": 1\n    }')
  })

  it('replaces a non-object in the middle of the path', () => {
    const out = setValueAtPath(NESTED, ['settings', 'color', 'custom', 'x'], 1)
    expect(JSON.parse(out).settings.color.custom).toEqual({ x: 1 })
  })

  it('keeps tabs and CRLF line endings', () => {
    const text = '{\r\n\t"settings": {\r\n\t\t"a": 1\r\n\t}\r\n}\r\n'
    expect(setValueAtPath(text, ['settings', 'b'], [1])).toBe(
      '{\r\n\t"settings": {\r\n\t\t"a": 1,\r\n\t\t"b": [\r\n\t\t\t1\r\n\t\t]\r\n\t}\r\n}\r\n'
    )
  })

  it('throws on non-object JSON or an empty path', () => {
    expect(() => setValueAtPath('[]', ['a'], 1)).toThrow('theme.json must contain a JSON object')
    expect(() => setValueAtPath('{}', [], 1)).toThrow()
  })
})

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

describe('registerCustomTemplate input validation', () => {
  const entry = { name: 'a', title: 'A' }
  it('throws a friendly error on invalid JSON', () => {
    expect(() => registerCustomTemplate('{nope', entry)).toThrow('theme.json is not valid JSON')
  })
  it('throws on null and arrays', () => {
    expect(() => registerCustomTemplate('null', entry)).toThrow(
      'theme.json must contain a JSON object'
    )
    expect(() => registerCustomTemplate('[]', entry)).toThrow(
      'theme.json must contain a JSON object'
    )
  })
})

describe('setTopLevelValue edge cases', () => {
  it('leaves a nested key of the same name untouched', () => {
    const src = '{\n  "settings": {\n    "customTemplates": [1]\n  }\n}\n'
    const out = setTopLevelValue(src, 'customTemplates', [])
    expect(JSON.parse(out)).toEqual({ settings: { customTemplates: [1] }, customTemplates: [] })
  })
  it('ignores the key text inside a string value', () => {
    const src = '{\n  "title": "\\"customTemplates\\": x",\n  "customTemplates": [1]\n}\n'
    const out = setTopLevelValue(src, 'customTemplates', [2])
    expect(JSON.parse(out)).toEqual({ title: '"customTemplates": x', customTemplates: [2] })
  })
  it('uses tab indentation', () => {
    const out = setTopLevelValue('{\n\t"a": 1\n}\n', 'b', [1])
    expect(out).toBe('{\n\t"a": 1,\n\t"b": [\n\t\t1\n\t]\n}\n')
  })
  it('handles a file without a trailing newline', () => {
    expect(setTopLevelValue('{\n  "a": 1\n}', 'b', 2)).toBe('{\n  "a": 1,\n  "b": 2\n}')
    expect(setTopLevelValue('{\n  "a": 1\n}', 'a', 2)).toBe('{\n  "a": 2\n}')
  })
  it('replaces a scalar existing value', () => {
    expect(setTopLevelValue('{\n  "a": 1,\n  "b": 2\n}\n', 'a', [])).toBe(
      '{\n  "a": [],\n  "b": 2\n}\n'
    )
  })
  it('keeps CRLF line endings', () => {
    const src = '{\r\n  "a": 1\r\n}\r\n'
    expect(setTopLevelValue(src, 'b', [1])).toBe(
      '{\r\n  "a": 1,\r\n  "b": [\r\n    1\r\n  ]\r\n}\r\n'
    )
    expect(setTopLevelValue(src, 'a', [1])).toBe('{\r\n  "a": [\r\n    1\r\n  ]\r\n}\r\n')
  })
})

describe('formatting', () => {
  it('keeps short lists on one line, so theme.json still passes format:check', async () => {
    const before = `{
  "version": 3,
  "customTemplates": [
    {
      "name": "blank",
      "title": "Blank",
      "postTypes": ["page", "post"]
    }
  ]
}
`
    const long = Array.from({ length: 12 }, (_, i) => `a-long-post-type-${i}`)
    const out = setNamedEntry(before, 'customTemplates', {
      name: 'landing',
      title: 'Landing [draft], "a"',
      postTypes: ['page'],
      long,
    })
    expect(out).toContain('"postTypes": ["page", "post"]')
    expect(out).toContain('"postTypes": ["page"]')
    expect(JSON.parse(out).customTemplates[1].long).toEqual(long)
    expect(await check(out, { filepath: 'theme.json', printWidth: 100 })).toBe(true)
  })
})
