import { afterEach, describe, expect, it } from 'vitest'
import { createApp, h, nextTick, ref, type App } from 'vue'

import Dialog from '../dialog/Dialog.vue'
import Select from '../select.vue'
import SelectContent from '../select-content.vue'
import SelectItem from '../select-item.vue'
import SelectTrigger from '../select-trigger.vue'
import SelectValue from '../select-value.vue'

const mountedApps: Array<{ app: App, root: HTMLElement }> = []

const MODEL_OPTIONS = [
  'claude-haiku-4',
  'claude-sonnet-4',
  'gemini-4-hydrogen',
  'gemini-4-neon',
  'gpt-6.1-sol',
]

async function flushPromises() {
  await nextTick()
  await new Promise(resolve => setTimeout(resolve, 0))
  await nextTick()
}

function mountSelectInDialog(options: {
  dialogZIndex?: number
  disablePortal?: boolean
  searchThreshold?: number
} = {}) {
  const dialogOpen = ref(true)
  const selectOpen = ref(true)
  const selected = ref('gpt-6.1-sol')

  const root = document.createElement('div')
  document.body.appendChild(root)

  const app = createApp({
    render: () =>
      h(
        Dialog,
        {
          modelValue: dialogOpen.value,
          title: 'Test Dialog',
          trapFocus: true,
          zIndex: options.dialogZIndex,
          'onUpdate:modelValue': (value: boolean) => {
            dialogOpen.value = value
          },
        },
        {
          default: () =>
            h(
              Select,
              {
                modelValue: selected.value,
                open: selectOpen.value,
                'onUpdate:modelValue': (value: string) => {
                  selected.value = value
                },
                'onUpdate:open': (value: boolean) => {
                  selectOpen.value = value
                },
              },
              {
                default: () => [
                  h(SelectTrigger, { id: 'test-model-trigger' }, () => h(SelectValue)),
                  h(
                    SelectContent,
                    {
                      disablePortal: options.disablePortal,
                      searchPlaceholder: '搜索模型 ID...',
                      searchThreshold: options.searchThreshold ?? 4,
                    },
                    () =>
                      MODEL_OPTIONS.map(model =>
                        h(SelectItem, { key: model, value: model, textValue: model }, () => model),
                      ),
                  ),
                ],
              },
            ),
        },
      ),
  })

  app.mount(root)
  mountedApps.push({ app, root })

  return { dialogOpen, selectOpen, selected }
}

afterEach(() => {
  for (const { app, root } of mountedApps.splice(0)) {
    app.unmount()
    root.remove()
  }
  document.body.innerHTML = ''
})

describe('SelectContent inside Dialog', () => {
  it('portals outside the clipped dialog by default and keeps search header outside the scrolling viewport', async () => {
    mountSelectInDialog()
    await flushPromises()

    const dialog = document.querySelector<HTMLElement>('[role="dialog"]')
    const listbox = document.querySelector<HTMLElement>('[role="listbox"]')
    const viewport = document.querySelector<HTMLElement>('[data-radix-select-viewport]')
    const searchInput = document.querySelector<HTMLInputElement>('input[placeholder="搜索模型 ID..."]')

    expect(dialog).not.toBeNull()
    expect(listbox).not.toBeNull()
    expect(viewport).not.toBeNull()
    expect(searchInput).not.toBeNull()

    // Portaled outside the overflow-hidden/transform dialog panel
    expect(dialog!.contains(listbox!)).toBe(false)

    // Search header is a fixed sibling inside listbox, NOT sticky inside the scrolling viewport
    expect(listbox!.contains(searchInput!)).toBe(true)
    expect(viewport!.contains(searchInput!)).toBe(false)
    expect(viewport!.className).toContain('min-h-0')
    expect(listbox!.className).toContain('var(--radix-select-content-available-height')
  })

  it('respects explicit disablePortal=true when requested', async () => {
    mountSelectInDialog({ disablePortal: true })
    await flushPromises()

    const dialog = document.querySelector<HTMLElement>('[role="dialog"]')
    const listbox = document.querySelector<HTMLElement>('[role="listbox"]')

    expect(dialog).not.toBeNull()
    expect(listbox).not.toBeNull()
    expect(dialog!.contains(listbox!)).toBe(true)
  })

  it('elevates z-index above high-z-index dialogs', async () => {
    mountSelectInDialog({ dialogZIndex: 250 })
    await flushPromises()

    const listbox = document.querySelector<HTMLElement>('[role="listbox"]')
    expect(listbox).not.toBeNull()
    // Dialog contentZIndex is 250 + 10 = 260, so SelectContent should be >= 280
    expect(Number(listbox!.style.zIndex)).toBeGreaterThanOrEqual(280)
  })

  it.each([
    { keyLabel: 'Tab', shiftKey: false },
    { keyLabel: 'Shift+Tab', shiftKey: true },
  ])('prevents $keyLabel from leaving the portaled search input', async ({ shiftKey }) => {
    mountSelectInDialog()
    await flushPromises()

    const searchInput = document.querySelector<HTMLInputElement>('input[placeholder="搜索模型 ID..."]')!
    searchInput.focus()
    const event = new KeyboardEvent('keydown', { key: 'Tab', shiftKey, bubbles: true, cancelable: true })
    searchInput.dispatchEvent(event)

    expect(event.defaultPrevented).toBe(true)
  })

  it('filters items via search input and closes only the select on Escape without closing the dialog', async () => {
    const { dialogOpen, selectOpen } = mountSelectInDialog()
    await flushPromises()

    const searchInput = document.querySelector<HTMLInputElement>('input[placeholder="搜索模型 ID..."]')!
    searchInput.focus()
    searchInput.value = 'gemini'
    searchInput.dispatchEvent(new Event('input', { bubbles: true }))
    await flushPromises()

    const options = Array.from(document.querySelectorAll<HTMLElement>('[role="listbox"] [role="option"]'))
    const visibleOptions = options.filter(option => !option.classList.contains('hidden'))
    expect(visibleOptions.map(option => option.textContent?.trim())).toEqual([
      'gemini-4-hydrogen',
      'gemini-4-neon',
    ])

    // Escape from the search input should close the select, NOT the dialog
    searchInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    await flushPromises()

    expect(selectOpen.value).toBe(false)
    expect(dialogOpen.value).toBe(true)
  })
})
