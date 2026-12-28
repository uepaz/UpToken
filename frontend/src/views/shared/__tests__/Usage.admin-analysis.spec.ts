import { afterEach, expect, it, vi } from 'vitest'
import { createApp, nextTick, type App } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { usageApi } from '@/api/usage'
import Usage from '../Usage.vue'

vi.mock('@/stores/auth', () => ({ useAuthStore: () => ({ canAccessAdmin: true }) }))
vi.mock('@/api/users', () => ({
  usersApi: { getAllUsers: async () => [{ id: 'a', username: 'Alice' }, { id: 'b', username: 'Bob' }] },
}))
vi.mock('@/api/usage', () => ({
  usageApi: {
    getAllUsageRecords: vi.fn().mockResolvedValue({ records: [], total: 0 }),
    getUsageStats: vi.fn().mockResolvedValue({}),
    getUsageByModel: vi.fn(async ({ user_id = 'global' }) => [{ model: `model-${user_id}` }]),
    getUsageByProvider: vi.fn(async ({ user_id = 'global' }) => [{ provider: `provider-${user_id}` }]),
    getUsageByApiFormat: vi.fn(async ({ user_id }) => user_id
      ? [{ api_format: 'openai:chat', request_count: user_id === 'a' ? 17 : 23 }]
      : []),
  },
}))
vi.mock('@/features/usage/components/RequestDetailDrawer.vue', () => ({ default: { render: () => null } }))
vi.mock('@/features/usage/components/UsageRecordsTable.vue', async () => {
  const { defineComponent, h } = await import('vue')
  return {
    default: defineComponent({
      emits: ['update:filterUser', 'update:filterStatus', 'update:timeRange'],
      setup: (_, { emit }) => () => h('div', [
        ...['a', 'b'].map(id => h('button', { id, onClick: () => emit('update:filterUser', id) })),
        h('button', { id: 'week', onClick: () => emit('update:timeRange', { preset: 'last7days' }) }),
        h('button', { id: 'failed', onClick: () => emit('update:filterStatus', 'failed') }),
      ]),
    }),
  }
})

let app: App
afterEach(() => {
  app.unmount()
  document.body.replaceChildren()
})

it('shows all three analyses for the selected user and ignores superseded data', async () => {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/admin/usage', component: Usage }],
  })
  await router.push('/admin/usage')
  document.body.innerHTML = '<div id="header-actions-right"></div><div id="app"></div>'
  app = createApp(Usage).use(router)
  app.mount('#app')
  const root = document.querySelector('#app')!
  const click = (selector: string) => root.querySelector<HTMLButtonElement>(selector)!.click()
  const tables = () => Array.from(root.querySelectorAll('table'), table => table.textContent)
  await vi.waitFor(() => expect(tables()[0]).toContain('model-global'))

  click('#a')
  await vi.waitFor(() => expect(tables()[0]).toContain('model-a'))
  expect(tables()[1]).toContain('provider-a')
  expect(tables()[2]).toContain('17')
  expect(root.textContent).toContain('Alice')
  expect(document.querySelector('#header-actions-right button')).toBeTruthy()
  click('#week')
  await vi.waitFor(() => expect(usageApi.getUsageByApiFormat).toHaveBeenCalledWith(
    expect.objectContaining({ user_id: 'a', preset: 'last7days' }), expect.anything(),
  ))
  expect(root.textContent).toContain('最近7天')

  let finish!: () => void
  vi.mocked(usageApi.getUsageByModel).mockImplementationOnce(() => new Promise(resolve => {
    finish = () => resolve([])
  }))
  click('#b')
  await nextTick()
  expect(tables()).toHaveLength(3)
  expect(tables().every(table => table?.includes('加载中'))).toBe(true)
  expect(root.textContent).not.toContain('model-a')
  await vi.waitFor(() => expect(finish).toBeDefined())
  click('#a')
  await vi.waitFor(() => expect(tables()[0]).toContain('model-a'))
  finish()
  await nextTick()
  await nextTick()
  expect(tables()[0]).toContain('model-a')

  click('#b')
  await vi.waitFor(() => expect(tables()[1]).toContain('provider-b'))
  expect(tables()[2]).toContain('23')
  click('#failed')
  await nextTick()
  expect(tables()).toHaveLength(0)
  const clear = Array.from(root.querySelectorAll('button')).find(button => button.textContent?.includes('清除筛选'))
  expect(clear).toBeDefined()
  clear!.click()
  await vi.waitFor(() => expect(tables()[0]).toContain('model-global'))
  expect(router.currentRoute.value.query.user_id).toBeUndefined()

  vi.mocked(usageApi.getUsageByModel).mockResolvedValueOnce([])
  vi.mocked(usageApi.getUsageByProvider).mockResolvedValueOnce([])
  vi.mocked(usageApi.getUsageByApiFormat).mockResolvedValueOnce([])
  await router.replace('/admin/usage?user_id=empty')
  await vi.waitFor(() => expect(tables().map(text => text?.includes('暂无'))).toEqual([true, true, true]))
})
