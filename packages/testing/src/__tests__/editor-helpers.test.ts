// @vitest-environment node
import { describe, it, expect, vi } from 'vitest'
import {
  postEditorUrl,
  siteEditorUrl,
  editorCanvas,
  dismissEditorModals,
  openPostEditor,
  openSiteEditor,
} from '../utils/playwright-helpers'

type Fake = Record<string, unknown>
const asPage = (p: Fake) => p as never

describe('editor helpers', () => {
  it('builds editor URLs', () => {
    expect(postEditorUrl(42)).toBe('/wp-admin/post.php?post=42&action=edit')
    expect(siteEditorUrl({ postType: 'wp_template_part', postId: 'basic-theme//header' })).toBe(
      '/wp-admin/site-editor.php?postType=wp_template_part&postId=basic-theme%2F%2Fheader&canvas=edit'
    )
  })

  it('returns the iframe content frame when present', async () => {
    const frame = { name: 'F' }
    const page = {
      waitForSelector: vi.fn().mockResolvedValue({ contentFrame: async () => frame }),
    }
    expect(await editorCanvas(asPage(page))).toBe(frame)
    expect(page.waitForSelector).toHaveBeenCalledWith('iframe[name="editor-canvas"]', {
      state: 'attached',
      timeout: 10000,
    })
  })

  it('falls back to the page when the canvas is not iframed', async () => {
    const page = { waitForSelector: vi.fn().mockRejectedValue(new Error('Timeout')) }
    expect(await editorCanvas(asPage(page))).toBe(page)
  })

  it('presses Escape until no modal overlay is visible, at most 3 times', async () => {
    const visible = [true, true, false]
    const page = {
      isVisible: vi.fn(async () => visible.shift() ?? false),
      keyboard: { press: vi.fn().mockResolvedValue(undefined) },
    }
    await dismissEditorModals(asPage(page))
    expect(page.keyboard.press).toHaveBeenCalledTimes(2)
    expect(page.keyboard.press).toHaveBeenCalledWith('Escape')

    const stuck = {
      isVisible: vi.fn().mockResolvedValue(true),
      keyboard: { press: vi.fn().mockResolvedValue(undefined) },
    }
    await dismissEditorModals(asPage(stuck))
    expect(stuck.keyboard.press).toHaveBeenCalledTimes(3)
  })

  it('opens the post and site editors and returns the canvas', async () => {
    const frame = { waitForSelector: vi.fn().mockResolvedValue(null) }
    const page = {
      goto: vi.fn().mockResolvedValue(null),
      waitForSelector: vi.fn().mockResolvedValue({ contentFrame: async () => frame }),
      isVisible: vi.fn().mockResolvedValue(false),
      keyboard: { press: vi.fn() },
    }
    expect(await openPostEditor(asPage(page), 7)).toBe(frame)
    expect(page.goto).toHaveBeenCalledWith('/wp-admin/post.php?post=7&action=edit')
    expect(frame.waitForSelector).toHaveBeenCalledWith('.editor-styles-wrapper')
    expect(await openSiteEditor(asPage(page), { postType: 'wp_template', postId: 'a//b' })).toBe(
      frame
    )
    expect(page.goto).toHaveBeenLastCalledWith(
      '/wp-admin/site-editor.php?postType=wp_template&postId=a%2F%2Fb&canvas=edit'
    )
  })
})
