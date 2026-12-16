import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, nextTick, type App } from 'vue'
import type {
  ReferralDashboardResponse,
  UserReferralInviteItem,
  UserReferralListResponse,
  UserReferralRewardItem,
} from '@/api/referrals'
import { setI18nLocale } from '@/i18n'

const mocks = vi.hoisted(() => ({
  getMyReferral: vi.fn(),
  getMyReferralInvites: vi.fn(),
  getMyReferralRewards: vi.fn(),
  copy: vi.fn(),
  error: vi.fn(),
}))
vi.mock('@/api/referrals', () => ({
  referralApi: {
    getMyReferral: mocks.getMyReferral,
    getMyReferralInvites: mocks.getMyReferralInvites,
    getMyReferralRewards: mocks.getMyReferralRewards,
  },
}))
vi.mock('@/composables/useClipboard', () => ({ useClipboard: () => ({ copyToClipboard: mocks.copy }) }))
vi.mock('@/composables/useToast', () => ({ useToast: () => ({ error: mocks.error }) }))

import ReferralCenter from '../ReferralCenter.vue'

const mounted: Array<{ app: App; root: HTMLElement }> = []
const data: ReferralDashboardResponse = {
  invite_code: 'TEST123',
  invitation_link: '/register?invite=TEST123',
  summary: { total_invites: 0, effective_invites: 0, paid_reward_usd: 0, pending_reward_usd: 0, reversed_reward_usd: 0 },
}

const emptyInvites: UserReferralListResponse<UserReferralInviteItem> = {
  items: [],
  total: 0,
  limit: 10,
  offset: 0,
}

const emptyRewards: UserReferralListResponse<UserReferralRewardItem> = {
  items: [],
  total: 0,
  limit: 10,
  offset: 0,
}

async function settle() {
  for (let index = 0; index < 8; index += 1) {
    await Promise.resolve()
    await nextTick()
  }
}

async function mountPage() {
  const root = document.createElement('div')
  document.body.appendChild(root)
  const app = createApp(ReferralCenter)
  app.mount(root)
  mounted.push({ app, root })
  await settle()
  return root
}

function button(root: HTMLElement, text: string) {
  const result = [...root.querySelectorAll('button')].find(item => item.textContent?.includes(text))
  if (!result) throw new Error(`Missing button: ${text}`)
  return result
}

beforeEach(() => {
  vi.resetAllMocks()
  setI18nLocale('zh-CN')
  mocks.getMyReferral.mockResolvedValue(structuredClone(data))
  mocks.getMyReferralInvites.mockResolvedValue(structuredClone(emptyInvites))
  mocks.getMyReferralRewards.mockResolvedValue(structuredClone(emptyRewards))
  mocks.copy.mockResolvedValue(true)
})

afterEach(() => {
  for (const { app, root } of mounted.splice(0)) {
    app.unmount()
    root.remove()
  }
})

describe('ReferralCenter', () => {
  it('displays and copies a complete shareable link, with a separate code action', async () => {
    const root = await mountPage()
    const expected = new URL(data.invitation_link, window.location.origin).href
    expect(root.querySelector('input')?.value).toBe(expected)
    const input = root.querySelector('input')!
    input.focus()
    expect(input.selectionStart).toBe(0)
    expect(input.selectionEnd).toBe(expected.length)
    button(root, '复制邀请链接').click()
    expect(mocks.copy).toHaveBeenLastCalledWith(expected)
    button(root, '复制邀请码').click()
    expect(mocks.copy).toHaveBeenLastCalledWith('TEST123')
    expect(root.textContent).toContain('还没有邀请记录')
    expect(root.textContent).not.toContain('待发返利尚未入账')
  })

  it('links each tab to its panel and supports manual keyboard activation', async () => {
    const root = await mountPage()
    const tablist = root.querySelector<HTMLElement>('[role="tablist"]')!
    const [invitesTab, rewardsTab] = tablist.querySelectorAll<HTMLButtonElement>('[role="tab"]')
    const invitesPanel = document.getElementById(invitesTab.getAttribute('aria-controls')!)!
    const rewardsPanel = document.getElementById(rewardsTab.getAttribute('aria-controls')!)!
    const press = async (tab: HTMLButtonElement, key: string) => {
      tab.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
      await settle()
    }

    expect(invitesPanel.getAttribute('role')).toBe('tabpanel')
    expect(invitesPanel.getAttribute('aria-labelledby')).toBe(invitesTab.id)
    expect(rewardsPanel.getAttribute('role')).toBe('tabpanel')
    expect(rewardsPanel.getAttribute('aria-labelledby')).toBe(rewardsTab.id)
    expect(invitesPanel.hidden).toBe(false)
    expect(rewardsPanel.hidden).toBe(true)

    expect(tablist.tabIndex).toBe(0)
    tablist.focus()
    await settle()
    expect(document.activeElement).toBe(invitesTab)
    expect(rewardsTab.tabIndex).toBe(-1)
    await press(invitesTab, 'ArrowRight')
    expect(document.activeElement).toBe(rewardsTab)
    expect(rewardsTab.tabIndex).toBe(0)
    expect(invitesTab.tabIndex).toBe(-1)
    expect(invitesTab.getAttribute('aria-selected')).toBe('true')
    expect(mocks.getMyReferralRewards).toHaveBeenCalledTimes(1)

    await press(rewardsTab, 'Enter')
    expect(rewardsTab.getAttribute('aria-selected')).toBe('true')
    expect(invitesPanel.hidden).toBe(true)
    expect(rewardsPanel.hidden).toBe(false)
    expect(rewardsPanel.textContent).toContain('暂无返利明细')
    expect(mocks.getMyReferralRewards).toHaveBeenCalledTimes(2)

    await press(rewardsTab, 'Home')
    expect(document.activeElement).toBe(invitesTab)
    await press(invitesTab, 'End')
    expect(document.activeElement).toBe(rewardsTab)
    await press(rewardsTab, 'ArrowLeft')
    expect(document.activeElement).toBe(invitesTab)
    await press(invitesTab, ' ')
    expect(invitesTab.getAttribute('aria-selected')).toBe('true')
    expect(invitesPanel.hidden).toBe(false)
  })

  it('preserves a configured absolute invite URL and renders invite list with pending reward hint', async () => {
    mocks.getMyReferral.mockResolvedValue({
      ...data,
      invitation_link: 'https://gateway.example.com/register?invite=TEST123',
      summary: { total_invites: 2, effective_invites: 1, paid_reward_usd: 20, pending_reward_usd: 5, reversed_reward_usd: 4 },
    })
    mocks.getMyReferralInvites.mockResolvedValue({
      items: [
        {
          id: 'rel-1',
          invitee_username: 'lin_studio',
          invitee_email_masked: 'l***@s***.dev',
          first_paid: true,
          first_paid_at_unix_secs: 1765800000,
          created_at_unix_secs: 1765790000,
          paid_reward_usd: 20,
          pending_reward_usd: 5,
          reversed_reward_usd: 4,
          reward_count: 2,
        },
        {
          id: 'rel-2',
          invitee_username: 'Noah_Z',
          invitee_email_masked: null,
          first_paid: false,
          first_paid_at_unix_secs: null,
          created_at_unix_secs: 1765780000,
          paid_reward_usd: 0,
          pending_reward_usd: 0,
          reversed_reward_usd: 0,
          reward_count: 0,
        },
      ],
      total: 2,
      limit: 10,
      offset: 0,
    })
    mocks.getMyReferralRewards.mockResolvedValue({
      items: [
        {
          id: 'rew-1',
          referral_id: 'rel-1',
          invitee_username: 'lin_studio',
          reward_type: 'headcount',
          order_amount_usd: 25,
          amount_usd: 2.5,
          reversed_amount_usd: 0,
          status: 'applied',
          created_at_unix_secs: 1765800100,
        },
      ],
      total: 1,
      limit: 10,
      offset: 0,
    })

    const root = await mountPage()
    expect(root.querySelector('input')?.value).toBe('https://gateway.example.com/register?invite=TEST123')
    expect(root.textContent).toContain('$20.00')
    expect(root.textContent).toContain('$5.00')
    expect(root.textContent).toContain('$4.00')
    expect(root.textContent).toContain('已完成首次付款的受邀用户')
    expect(root.textContent).not.toContain('还没有邀请记录')
    expect(root.textContent).toContain('lin_studio')
    expect(root.textContent).toContain('Noah_Z')
    expect(root.textContent).toContain('l***@s***.dev')
    expect(root.textContent).toContain('待发 $5.00')

    button(root, '明细 (2)').click()
    await settle()
    expect(document.activeElement).toBe(button(root, '返利明细'))
    expect(mocks.getMyReferralRewards).toHaveBeenLastCalledWith({
      search: undefined,
      referral_id: 'rel-1',
      status: undefined,
      limit: 10,
      offset: 0,
    })
    expect(root.querySelector('tbody')?.textContent).toContain('lin_studio')
    expect(root.textContent).toContain('首充奖励')
    expect(root.textContent).not.toContain('人头奖励')
  })

  it('allows retry after loading fails without showing fabricated zero statistics', async () => {
    mocks.getMyReferral.mockRejectedValueOnce(new Error('unavailable'))
    const root = await mountPage()
    expect(root.textContent).toContain('邀请数据暂不可用')
    expect(root.querySelector('input')).toBeNull()
    expect(root.textContent).not.toContain('$0.00')
    button(root, '重新加载').click()
    await settle()
    expect(mocks.getMyReferral).toHaveBeenCalledTimes(2)
    expect(root.querySelector('input')?.value).toContain('TEST123')
  })

  it('keeps share actions translated in English', async () => {
    setI18nLocale('en-US')
    const root = await mountPage()
    expect(button(root, 'Copy invite link')).toBeTruthy()
    expect(button(root, 'Copy invite code')).toBeTruthy()
    expect(root.textContent).toContain('Invite friends')
    expect(root.textContent).toContain('Invite list')
    expect(root.textContent).toContain('Reward history')
  })

  it('translates the retry action after an error', async () => {
    setI18nLocale('en-US')
    mocks.getMyReferral.mockRejectedValueOnce(new Error('unavailable'))
    const root = await mountPage()
    expect(button(root, 'Reload')).toBeTruthy()
    expect(root.textContent).toContain('Referral data is currently unavailable')
  })
})
