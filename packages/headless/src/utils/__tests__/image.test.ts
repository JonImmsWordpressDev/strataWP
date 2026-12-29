import { describe, expect, it } from 'vitest'
import { getImageSrcSet, getOptimizedImageUrl } from '../image.js'
import type { WPMedia } from '../../types/wordpress.js'

const size = (file: string, width: number, height: number) => ({
  file,
  width,
  height,
  mime_type: 'image/jpeg',
  source_url: `https://ex.test/${file}`,
})

const media = (width: number, height: number, sizes?: Record<string, ReturnType<typeof size>>) =>
  ({
    source_url: 'https://ex.test/photo.jpg',
    media_details: { width, height, sizes },
  }) as unknown as WPMedia

const landscape = media(2000, 1333, {
  thumbnail: size('photo-150x150.jpg', 150, 150),
  medium: size('photo-300x200.jpg', 300, 200),
  large: size('photo-1024x682.jpg', 1024, 682),
  full: size('photo.jpg', 2000, 1333),
})

describe('getImageSrcSet', () => {
  it('leaves out a square thumbnail of a landscape image', () => {
    expect(getImageSrcSet(landscape)).toBe(
      'https://ex.test/photo-300x200.jpg 300w, https://ex.test/photo-1024x682.jpg 1024w, https://ex.test/photo.jpg 2000w'
    )
  })

  it('keeps the same-ratio sizes of a portrait image', () => {
    const portrait = media(1000, 1500, {
      thumbnail: size('p-150x150.jpg', 150, 150),
      medium: size('p-200x300.jpg', 200, 300),
      large: size('p-683x1024.jpg', 683, 1024),
      full: size('photo.jpg', 1000, 1500),
    })
    expect(getImageSrcSet(portrait)).toBe(
      'https://ex.test/p-200x300.jpg 200w, https://ex.test/p-683x1024.jpg 683w, https://ex.test/photo.jpg 1000w'
    )
  })

  it('falls back to the full image when no size matches', () => {
    const only = media(2000, 1333, { thumbnail: size('photo-150x150.jpg', 150, 150) })
    expect(getImageSrcSet(only)).toBe('https://ex.test/photo.jpg 2000w')
  })

  it('handles media without sizes', () => {
    expect(getImageSrcSet(media(800, 600))).toBe('https://ex.test/photo.jpg 800w')
  })

  it('keeps every size when the full dimensions are unknown', () => {
    const unknown = media(0, 0, { thumbnail: size('photo-150x150.jpg', 150, 150) })
    expect(getImageSrcSet(unknown)).toBe('https://ex.test/photo-150x150.jpg 150w')
  })
})

describe('getOptimizedImageUrl', () => {
  it('skips a crop with a different ratio for a small width', () => {
    expect(getOptimizedImageUrl(landscape, { width: 120 })).toBe(
      'https://ex.test/photo-300x200.jpg'
    )
  })

  it('returns the full image when no same-ratio size is wide enough', () => {
    expect(getOptimizedImageUrl(landscape, { width: 3000 })).toBe('https://ex.test/photo.jpg')
  })
})
