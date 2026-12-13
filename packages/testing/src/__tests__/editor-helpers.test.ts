// @vitest-environment node
import { describe, it, expect, vi } from 'vitest'
import {
  postEditorUrl,
  siteEditorUrl,
  editorCanvas,
  dismissEditorModals,
  openPostEditor,
  openSiteEditor,
  stylesheetsLoaded,
  patternsResolved,
  EDITOR_READY_TIMEOUT,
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

  const CANVAS = 'iframe[name="editor-canvas"], .editor-styles-wrapper'

  it('waits once for the iframe or a non-iframed wrapper and returns the iframe content frame', async () => {
    const frame = { name: 'F' }
    const page = {
      waitForSelector: vi.fn().mockResolvedValue({
        evaluate: async (fn: (el: { tagName: string }) => boolean) => fn({ tagName: 'IFRAME' }),
        contentFrame: async () => frame,
      }),
    }
    expect(await editorCanvas(asPage(page))).toBe(frame)
    expect(page.waitForSelector).toHaveBeenCalledTimes(1)
    expect(page.waitForSelector).toHaveBeenCalledWith(CANVAS, {
      state: 'attached',
      timeout: EDITOR_READY_TIMEOUT,
    })
  })

  it('returns the page when the wrapper matched in the main document (not iframed)', async () => {
    const page = {
      waitForSelector: vi.fn().mockResolvedValue({
        evaluate: async (fn: (el: { tagName: string }) => boolean) => fn({ tagName: 'DIV' }),
        contentFrame: async () => null,
      }),
    }
    expect(await editorCanvas(asPage(page))).toBe(page)
  })

  it('propagates a timeout instead of silently falling back', async () => {
    const page = { waitForSelector: vi.fn().mockRejectedValue(new Error('Timeout')) }
    await expect(editorCanvas(asPage(page))).rejects.toThrow('Timeout')
  })

  it('throws when the iframe has no content frame', async () => {
    const page = {
      waitForSelector: vi.fn().mockResolvedValue({
        evaluate: async (fn: (el: { tagName: string }) => boolean) => fn({ tagName: 'IFRAME' }),
        contentFrame: async () => null,
      }),
    }
    await expect(editorCanvas(asPage(page))).rejects.toThrow(/content frame/)
  })

  it('treats a stylesheet link as loaded only once it has a sheet', () => {
    const doc = (links: { sheet: object | null }[]) =>
      ({ querySelectorAll: () => links }) as unknown as Document
    expect(stylesheetsLoaded(doc([{ sheet: {} }, { sheet: {} }]))).toBe(true)
    expect(stylesheetsLoaded(doc([{ sheet: {} }, { sheet: null }]))).toBe(false)
    expect(stylesheetsLoaded(doc([]))).toBe(true)
  })

  it('treats pattern blocks as resolved only once no core/pattern placeholder is left in the canvas', () => {
    const selectors: string[] = []
    const doc = (placeholder: object | null) =>
      ({
        querySelector: (selector: string) => {
          selectors.push(selector)
          return placeholder
        },
      }) as unknown as Document
    expect(patternsResolved(doc(null))).toBe(true)
    expect(patternsResolved(doc({}))).toBe(false)
    expect(selectors).toEqual([
      '.editor-styles-wrapper [data-type="core/pattern"]',
      '.editor-styles-wrapper [data-type="core/pattern"]',
    ])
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

  function fakeEditor() {
    const frame = {
      waitForSelector: vi.fn().mockResolvedValue(null),
      waitForFunction: vi.fn().mockResolvedValue(null),
    }
    const page = {
      goto: vi.fn().mockResolvedValue(null),
      waitForSelector: vi.fn().mockResolvedValue({
        evaluate: async (fn: (el: { tagName: string }) => boolean) => fn({ tagName: 'IFRAME' }),
        contentFrame: async () => frame,
      }),
      isVisible: vi.fn().mockResolvedValue(false),
      keyboard: { press: vi.fn() },
    }
    return { frame, page }
  }

  it('opens the post editor and waits for rendered post content, resolved patterns and loaded stylesheets', async () => {
    const { frame, page } = fakeEditor()
    expect(await openPostEditor(asPage(page), 7)).toBe(frame)
    expect(page.goto).toHaveBeenCalledWith('/wp-admin/post.php?post=7&action=edit')
    expect(frame.waitForSelector).toHaveBeenCalledWith(
      '.editor-styles-wrapper .wp-block-post-content [data-block]',
      { state: 'attached', timeout: EDITOR_READY_TIMEOUT }
    )
    expect(frame.waitForFunction).toHaveBeenCalledWith(patternsResolved, undefined, {
      timeout: EDITOR_READY_TIMEOUT,
    })
    expect(frame.waitForFunction).toHaveBeenCalledWith(stylesheetsLoaded, undefined, {
      timeout: EDITOR_READY_TIMEOUT,
    })
  })

  it('opens the Site Editor and waits for any rendered block, resolved patterns and loaded stylesheets', async () => {
    const { frame, page } = fakeEditor()
    expect(await openSiteEditor(asPage(page), { postType: 'wp_template', postId: 'a//b' })).toBe(
      frame
    )
    expect(page.goto).toHaveBeenLastCalledWith(
      '/wp-admin/site-editor.php?postType=wp_template&postId=a%2F%2Fb&canvas=edit'
    )
    expect(frame.waitForSelector).toHaveBeenCalledWith('.editor-styles-wrapper [data-block]', {
      state: 'attached',
      timeout: EDITOR_READY_TIMEOUT,
    })
    expect(frame.waitForFunction).toHaveBeenCalledWith(patternsResolved, undefined, {
      timeout: EDITOR_READY_TIMEOUT,
    })
    expect(frame.waitForFunction).toHaveBeenCalledWith(stylesheetsLoaded, undefined, {
      timeout: EDITOR_READY_TIMEOUT,
    })
  })
})
