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

  it('is not in step when a value differs', () => {
    const user = userStyles(JSON.stringify({ styles: { color: { text: '#333' } } }))
    expect(stylesInStep(user!, theme)).toBe(false)
    const arr = userStyles(
      JSON.stringify({ settings: { color: { palette: [{ slug: 'a', color: '#999' }] } } })
    )
    expect(stylesInStep(arr!, theme)).toBe(false)
  })

  it('hashes the user side stably and the file side by the user leaf paths', () => {
    const user = userStyles(JSON.stringify({ styles: { color: { text: '#222' } } }))!
    expect(stylesDbHash(user)).toBe(stylesFileHash(user, theme))
    const changed = { ...theme, settings: { layout: { contentSize: '99rem' } } }
    expect(stylesFileHash(user, changed)).toBe(stylesFileHash(user, theme))
  })

  it('file hash differs when a user leaf differs in the file', () => {
    const user = userStyles(JSON.stringify({ styles: { color: { text: '#333' } } }))!
    expect(stylesFileHash(user, theme)).not.toBe(stylesDbHash(user))
  })
})
