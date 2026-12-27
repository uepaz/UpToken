import axios from 'axios'
import { ref } from 'vue'
import { authApi, type RegistrationPrivacyPolicySettings } from '@/api/auth'
import { oauthApi } from '@/api/oauth'
import { useToast } from '@/composables/useToast'
import { useI18n } from '@/i18n'
import { parseApiError } from '@/utils/errorParser'

export function isPrivacyPolicyRequired(error: unknown): boolean {
  return axios.isAxiosError(error) && error.response?.data?.code === 'privacy_policy_required'
}

export function useRegistrationPolicy() {
  const { t } = useI18n()
  const { error: showError } = useToast()
  const privacyPolicy = ref<RegistrationPrivacyPolicySettings>({
    enabled: false,
    format: 'markdown',
    content: '',
    version: '',
  })
  const oauthRegistrationPending = ref(false)

  async function refreshPrivacyPolicy() {
    const settings = await authApi.getRegistrationSettings().catch(() => null)
    // Replacing the object also resets consent when the refresh must be retried.
    privacyPolicy.value = settings?.privacy_policy ?? { ...privacyPolicy.value }
    showError(t('site.auth.privacyPolicyRequired'))
  }

  async function startOAuthRegistration(providerType: string, version: string) {
    if (oauthRegistrationPending.value) return
    oauthRegistrationPending.value = true
    try {
      window.location.href = await oauthApi.createRegistrationAuthorization(providerType, version)
    } catch (error) {
      if (isPrivacyPolicyRequired(error)) {
        await refreshPrivacyPolicy()
        return
      }
      showError(parseApiError(error, t('site.auth.failed')))
    } finally {
      oauthRegistrationPending.value = false
    }
  }

  return { privacyPolicy, refreshPrivacyPolicy, oauthRegistrationPending, startOAuthRegistration }
}
