import { describe, expect, it } from 'vitest'
import { stylesDbHash, stylesFileHash, stylesInStep, userStyles } from '../styles'

const theme = {
  version: 3,
  settings: {
    color: { palette: [{ slug: 'a', color: '#111' }] },
    layout: { contentSize: '40rem' },
  },
  styles: { color: { text: '#222' }, typography: { fontSize: '1rem' } },
}

describe('styles helpers', () => {
  it('returns null for a record with nothing customised', () => {
    expect(userStyles('{"version":3,"isGlobalStylesUserThemeJSON":true}')).toBeNull()
    expect(userStyles('{"version":3,"settings":{},"styles":{}}')).toBeNull()
  })

  it('keeps only settings and styles', () => {
    expect(userStyles('{"version":3,"styles":{"color":{"text":"#222"}}}')).toEqual({
      styles: { color: { text: '#222' } },
    })
  })

  it('is in step when every leaf matches theme.json', () => {
    const user = userStyles(
      JSON.stringify({
        settings: { color: { palette: [{ slug: 'a', color: '#111' }] } },
        styles: { color: { text: '#222' } },
      })
    )
    expect(stylesInStep(user!, theme)).toBe(true)
  })

  it('compares the theme origin of a preset list with the flat theme.json array', () => {
    const inStep = userStyles(
      JSON.stringify({
        settings: { color: { palette: { theme: [{ slug: 'a', color: '#111' }] } } },
      })
    )
    expect(stylesInStep(inStep!, theme)).toBe(true)
    const changed = userStyles(
      JSON.stringify({
        settings: { color: { palette: { theme: [{ slug: 'a', color: '#999' }] } } },
      })
    )
    expect(stylesInStep(changed!, theme)).toBe(false)
    const custom = userStyles(
      JSON.stringify({
        settings: { color: { palette: { custom: [{ slug: 'z', color: '#000' }] } } },
      })
    )
    expect(stylesInStep(custom!, theme)).toBe(false)
  })

  it('handles preset lists under blocks and a theme key in theme.json', () => {
    const user = userStyles(
      JSON.stringify({
        settings: {
          blocks: {
            'core/button': { color: { palette: { theme: [{ slug: 'a', color: '#111' }] } } },
          },
        },
      })
    )
    const file = {
      settings: {
        blocks: {
          'core/button': { color: { palette: { theme: [{ slug: 'a', color: '#111' }] } } },
        },
      },
    }
    expect(stylesInStep(user!, file)).toBe(true)
    expect(stylesInStep(user!, { settings: { blocks: {} } })).toBe(false)
  })

  it('is not in step when a value differs', () => {
    const user = userStyles(JSON.stringify({ styles: { color: { text: '#333' } } }))
    expect(stylesInStep(user!, theme)).toBe(false)
    const arr = userStyles(
      JSON.stringify({ settings: { color: { palette: [{ slug: 'a', color: '#999' }] } } })
    )
    expect(stylesInStep(arr!, theme)).toBe(false)
  })

  it('treats a flat record preset list as the custom origin', () => {
    const flat = (palette: unknown[]) =>
      userStyles(JSON.stringify({ settings: { color: { palette } } }))!
    // Present by slug with the same value: in step, even though theme.json has more entries.
    const wide = {
      settings: { color: { palette: [theme.settings.color.palette[0], { slug: 'b' }] } },
    }
    expect(stylesInStep(flat([{ slug: 'a', color: '#111' }]), wide)).toBe(true)
    expect(stylesInStep(flat([{ slug: 'z', color: '#000' }]), wide)).toBe(false)
  })

  it('treats a record with only empty objects as nothing customised', () => {
    expect(userStyles('{"styles":{"color":{}}}')).toBeNull()
  })

  it('db hash ignores empty objects', () => {
    const a = userStyles(JSON.stringify({ styles: { color: { text: '#222' }, spacing: {} } }))!
    const b = userStyles(JSON.stringify({ styles: { color: { text: '#222' } } }))!
    expect(stylesDbHash(a)).toBe(stylesDbHash(b))
  })

  it('file hash covers settings and styles only, independent of the user leaves', () => {
    expect(stylesFileHash(theme)).toBe(stylesFileHash({ ...theme, version: 99, title: 'x' }))
    expect(stylesFileHash(theme)).not.toBe(
      stylesFileHash({ ...theme, styles: { color: { text: '#000' } } })
    )
    expect(stylesFileHash({})).toBe(stylesFileHash({ settings: {}, styles: {} }))
  })
})
