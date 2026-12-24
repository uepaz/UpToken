<template>
  <Dialog
    :model-value="open"
    :title="t('ui.importIntoCcSwitch')"
    trap-focus
    size="lg"
    @update:model-value="(value: boolean) => emit('update:open', value)"
  >
    <template #header>
      <div class="border-b border-border px-6 py-4">
        <div class="flex items-center gap-3">
          <div class="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 flex-shrink-0">
            <Download class="h-5 w-5 text-primary" />
          </div>
          <div class="flex-1 min-w-0">
            <h3 class="text-lg font-semibold text-foreground leading-tight">
              {{ t('ui.importIntoCcSwitch') }}
            </h3>
            <p class="text-xs text-muted-foreground truncate">
              {{ t('ui.currentKey') }}{{ apiKey?.name || apiKey?.key_display || t('ui.notSelected') }}
            </p>
          </div>
        </div>
      </div>
    </template>

    <div class="space-y-5">
      <div class="rounded-lg border border-border/60 bg-muted/30 p-3 text-xs text-muted-foreground">
        {{ t('ui.selectAClientAndModelIdImportOpensCcSwitch') }}
      </div>

      <div class="space-y-2">
        <Label class="text-sm font-semibold">{{ t('ui.targetClient') }}</Label>
        <div
          ref="targetButtons"
          class="grid grid-cols-2 sm:grid-cols-3 gap-2"
        >
          <Button
            v-for="option in targetOptions"
            :key="option.value"
            :disabled="loading"
            :data-testid="`ccswitch-target-${option.value}`"
            :variant="targetApp === option.value ? 'default' : 'outline'"
            class="justify-start h-auto py-3"
            @click="selectTarget(option.value)"
          >
            {{ option.label }}
          </Button>
        </div>
      </div>

      <div class="space-y-2">
        <Label
          for="ccswitch-provider-name"
          class="text-sm font-semibold"
        >{{ t('ui.siteName') }}</Label>
        <Input
          id="ccswitch-provider-name"
          :model-value="providerName"
          :disabled="loading"
          class="h-11 border-border/60"
          autocomplete="off"
          data-testid="ccswitch-provider-name"
          @update:model-value="updateProviderName"
        />
      </div>

      <div class="space-y-3">
        <Label class="text-sm font-semibold">
          {{ targetApp === 'claude' ? t('ui.modelSelection') : t('ui.modelId') }}
        </Label>

        <div class="space-y-3">
          <div
            v-for="field in modelFields"
            :key="field.key"
            class="space-y-1.5"
          >
            <Label
              :for="`ccswitch-model-${field.key}`"
              class="text-xs font-medium text-muted-foreground"
            >
              {{ field.label }}
            </Label>
            <Select
              v-model="modelIds[field.key]"
              :disabled="loading || !hasModelOptions"
            >
              <SelectTrigger
                :id="`ccswitch-model-${field.key}`"
                :data-testid="`ccswitch-model-select-${field.key}`"
                class="h-11 rounded-2xl border-border/60 bg-card/80 font-mono text-xs"
              >
                <SelectValue :placeholder="t('ui.selectModelId')" />
              </SelectTrigger>
              <SelectContent
                class="max-w-[min(26rem,calc(100vw-4rem))] max-h-[min(22rem,var(--radix-select-content-available-height,22rem))]"
                :search-placeholder="t('ui.searchModelIds')"
                :search-threshold="4"
              >
                <SelectItem
                  v-for="model in modelOptions"
                  :key="model"
                  :value="model"
                  :text-value="model"
                  class="font-mono"
                >
                  {{ model }}
                </SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        <p
          v-if="siteName"
          class="text-xs text-muted-foreground"
        >
          {{ modelHelpText }}
        </p>
        <p
          v-if="!preparing && !hasModelOptions"
          class="text-xs text-destructive"
        >
          {{ t('ui.noModelsAvailableAskAnAdministratorToConfigureModelsBefore') }}
        </p>
      </div>

      <div
        v-if="targetApp === 'codex'"
        class="flex items-center justify-between gap-4 rounded-lg border border-border/60 bg-muted/20 p-3.5"
      >
        <Label
          for="ccswitch-codex-native-imagegen"
          class="text-sm font-medium cursor-pointer"
        >
          {{ t('ui.codexNativeImageGenTool') }}
        </Label>
        <Switch
          id="ccswitch-codex-native-imagegen"
          v-model="codexNativeImageGen"
          :disabled="loading"
          data-testid="ccswitch-codex-native-imagegen-switch"
        />
      </div>

      <div
        v-if="preparing"
        class="text-xs text-muted-foreground"
      >
        {{ t('ui.loadingImportSettings') }}
      </div>
    </div>

    <template #footer>
      <Button
        data-testid="ccswitch-close"
        variant="outline"
        class="h-10 px-5"
        @click="emit('update:open', false)"
      >
        {{ t('ui.close') }}
      </Button>
      <Button
        data-testid="ccswitch-confirm"
        class="h-10 px-5 shadow-lg shadow-primary/20"
        :disabled="confirmDisabled"
        @click="confirmImport"
      >
        <Loader2
          v-if="loading"
          class="animate-spin h-4 w-4 mr-2"
        />
        {{ loading ? t('ui.preparing') : t('ui.importIntoCcSwitch') }}
      </Button>
    </template>
  </Dialog>
</template>

<script setup lang="ts">
import { computed, nextTick, reactive, ref, watch } from 'vue'
import { Download, Loader2 } from 'lucide-vue-next'
import {
  Button,
  Dialog,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
} from '@/components/ui'
import { meApi } from '@/api/me'
import {
  CC_SWITCH_TARGET_OPTIONS,
  buildCcSwitchProviderImportUrl,
  defaultCcSwitchProviderName,
  type CcSwitchModelIds,
  type CcSwitchTargetApp,
} from '@/features/api-keys/utils/ccswitchImport'
import { useI18n } from '@/i18n'
import { useToast } from '@/composables/useToast'
import { parseApiError } from '@/utils/errorParser'
import { log } from '@/utils/logger'

export interface CcSwitchImportableApiKey {
  id: string
  name?: string | null
  key_display?: string | null
  is_standalone?: boolean
  allowed_models?: string[] | null
}

const props = defineProps<{
  open: boolean
  apiKey: CcSwitchImportableApiKey | null
  plainApiKey?: string
  getFullApiKey: (apiKeyId: string) => Promise<{ key: string }>
}>()

const emit = defineEmits<{
  'update:open': [value: boolean]
}>()

const { t } = useI18n()
const { success, error: showError } = useToast()

const targetOptions = CC_SWITCH_TARGET_OPTIONS
const targetButtons = ref<HTMLElement | null>(null)
type CcSwitchModelFieldKey = keyof Required<CcSwitchModelIds>

interface CcSwitchModelField {
  key: CcSwitchModelFieldKey
  label: string
}

const targetApp = ref<CcSwitchTargetApp>('claude')
const codexNativeImageGen = ref(true)
const providerName = ref('')
const providerNameDirty = ref(false)
const siteName = ref('')
const modelIds = reactive<Record<CcSwitchModelFieldKey, string>>({
  default: '',
  haiku: '',
  sonnet: '',
  opus: '',
})
const baseUrl = ref('')
const availableModels = ref<string[]>([])
const preparing = ref(false)
const loading = ref(false)
let dialogVersion = 0

const modelOptions = computed(() => availableModels.value)
const hasModelOptions = computed(() => modelOptions.value.length > 0)
const confirmDisabled = computed(() =>
  loading.value || preparing.value || !hasModelOptions.value,
)
const modelFields = computed<CcSwitchModelField[]>(() => {
  if (targetApp.value === 'claude') {
    return [
      {
        key: 'haiku',
        get label() { return t('ui.haikuModelId') },
      },
      {
        key: 'sonnet',
        get label() { return t('ui.sonnetModelId') },
      },
      {
        key: 'opus',
        get label() { return t('ui.opusModelId') },
      },
    ]
  }

  return [
    {
      key: 'default',
      get label() { return t('ui.defaultModelId') },
    },
  ]
})
const modelHelpText = computed(() =>
  targetApp.value === 'claude'
    ? 'Claude Code 会分别写入 Haiku、Sonnet、Opus，Sonnet 同时作为默认模型；模型多时可在下拉中搜索并滚动选择。'
    : t('ui.selectFromSiteModels', { siteName: siteName.value }),
)

function uniqueModelNames(models: Array<{ name: string }>, allowedModels?: string[] | null): string[] {
  // Standalone keys treat both null and [] as unrestricted.
  const allowed = new Set(allowedModels?.map(name => name.trim().toLowerCase()))
  const names = new Set<string>()
  for (const model of models) {
    const name = String(model.name || '').trim()
    if (name && (!allowed.size || allowed.has(name.toLowerCase()))) names.add(name)
  }
  return Array.from(names)
}

function findRecommendedModel(
  models: string[],
  predicate: (model: string) => boolean,
): string | undefined {
  return models.find(model => predicate(model.toLowerCase()))
}

const CODEX_PREFERRED_DEFAULT_MODEL = 'gpt-6.2-sol'

function recommendedDefaultModel(app: CcSwitchTargetApp, models: string[]): string {
  const findModel = (predicate: (model: string) => boolean) =>
    findRecommendedModel(models, predicate)

  if (app === 'claude') {
    return findModel(model => model.includes('claude') && model.includes('sonnet'))
      || findModel(model => model.includes('claude'))
      || findModel(model => model.startsWith('gpt') || model.includes('gpt-'))
      || models[0]
      || ''
  }

  if (app === 'codex') {
    return findModel(model => model === CODEX_PREFERRED_DEFAULT_MODEL)
      || findModel(model => model.startsWith('gpt') || model.includes('gpt-'))
      || models[0]
      || ''
  }

  if (app === 'gemini') {
    return findModel(model => model.includes('gemini')) || models[0] || ''
  }

  return findModel(model => model.startsWith('gpt') || model.includes('gpt-'))
    || models[0]
    || ''
}

function recommendedModelIds(app: CcSwitchTargetApp, models: string[]): Record<CcSwitchModelFieldKey, string> {
  const defaultModel = recommendedDefaultModel(app, models)

  if (app !== 'claude') {
    return {
      default: defaultModel,
      haiku: '',
      sonnet: '',
      opus: '',
    }
  }

  const gptFallback = findRecommendedModel(
    models,
    model => model.startsWith('gpt') || model.includes('gpt-'),
  ) || defaultModel
  const sonnet = findRecommendedModel(
    models,
    model => model.includes('sonnet'),
  ) || findRecommendedModel(
    models,
    model => model.includes('claude'),
  ) || gptFallback

  return {
    default: sonnet,
    haiku: findRecommendedModel(models, model => model.includes('haiku')) || gptFallback,
    sonnet,
    opus: findRecommendedModel(models, model => model.includes('opus')) || sonnet,
  }
}

function applyRecommendedModelIds(app: CcSwitchTargetApp) {
  const recommended = recommendedModelIds(app, availableModels.value)
  for (const field of modelFields.value) {
    modelIds[field.key] = recommended[field.key]
  }
}

function updateProviderName(value: string) {
  providerName.value = value
  providerNameDirty.value = true
}

function selectedModelIds(): CcSwitchModelIds {
  if (targetApp.value === 'claude') {
    return {
      default: modelIds.sonnet.trim(),
      haiku: modelIds.haiku.trim(),
      sonnet: modelIds.sonnet.trim(),
      opus: modelIds.opus.trim(),
    }
  }

  return {
    default: modelIds.default.trim(),
  }
}

function selectTarget(value: CcSwitchTargetApp) {
  targetApp.value = value
  applyRecommendedModelIds(value)
}

function isMissingFullApiKeyError(message: string): boolean {
  return message.includes('没有存储完整密钥信息') || message.includes('缺少完整密钥')
}

function resetDialogState() {
  targetApp.value = 'claude'
  codexNativeImageGen.value = true
  providerNameDirty.value = false
  providerName.value = siteName.value
  baseUrl.value = ''
  availableModels.value = []
  for (const key of Object.keys(modelIds) as CcSwitchModelFieldKey[]) {
    modelIds[key] = ''
  }
}

async function prepareDialog(version: number) {
  preparing.value = true
  try {
    const [clientConfig, modelsResponse] = await Promise.all([
      meApi.getClientConfig(),
      meApi.getAvailableModels({
        limit: 1000,
        ...(props.apiKey?.is_standalone ? { standalone_key_id: props.apiKey.id } : {}),
      }),
    ])
    if (version !== dialogVersion) return
    baseUrl.value = clientConfig.base_url
    siteName.value = defaultCcSwitchProviderName(clientConfig.site_name)
    if (!providerNameDirty.value) {
      providerName.value = siteName.value
    }
    availableModels.value = uniqueModelNames(modelsResponse.models || [], props.apiKey?.allowed_models)
    applyRecommendedModelIds(targetApp.value)
  } catch (error) {
    if (version !== dialogVersion) return
    log.error('加载 CC Switch 导入配置失败:', error)
    showError(parseApiError(error, t('ui.failedToLoadCcSwitchImportSettings')))
  } finally {
    if (version === dialogVersion) {
      preparing.value = false
    }
  }
}

async function confirmImport() {
  if (!props.open || !props.apiKey || preparing.value || loading.value) return

  if (!hasModelOptions.value) {
    showError(t('ui.noModelsAvailableAskAnAdministratorToConfigureModelsBeforeb336abe'))
    return
  }

  const missingModelField = modelFields.value.find(field => !modelIds[field.key].trim())
  if (missingModelField) {
    showError(`请填写${missingModelField.label}`)
    return
  }

  const version = dialogVersion
  const keyId = props.apiKey.id
  const settings = {
    targetApp: targetApp.value,
    apiKeyName: props.apiKey.name || props.apiKey.key_display || '',
    siteName: siteName.value,
    modelIds: selectedModelIds(),
    providerName: providerName.value,
    codexNativeImageGen: targetApp.value === 'codex' && codexNativeImageGen.value,
  }
  loading.value = true
  try {
    const resolvedBaseUrl = baseUrl.value || (await meApi.getClientConfig()).base_url
    if (version !== dialogVersion) return
    const apiKeyValue = props.plainApiKey || (await props.getFullApiKey(keyId)).key
    if (version !== dialogVersion) return
    const importUrl = buildCcSwitchProviderImportUrl({
      ...settings,
      baseUrl: resolvedBaseUrl,
      apiKey: apiKeyValue,
    })

    if (importUrl.length > 8000) {
      showError(t('ui.theCcSwitchImportUrlIsTooLongSelectFewer'))
      return
    }

    window.location.href = importUrl
    success(t('ui.allowYourBrowserToOpenCcSwitchWhenPrompted'))
    emit('update:open', false)
  } catch (error) {
    if (version !== dialogVersion) return
    log.error('生成 CC Switch 导入链接失败:', error)
    const message = parseApiError(error, t('ui.failedToGenerateCcSwitchImportUrl'))
    showError(
      isMissingFullApiKeyError(message)
        ? t('ui.theFullKeyIsUnavailableCreateANewApiKey')
        : message,
    )
  } finally {
    if (version === dialogVersion) loading.value = false
  }
}

watch([() => props.open, () => props.apiKey?.id], ([open, keyId], _, onCleanup) => {
  loading.value = false
  preparing.value = false
  if (!open || !keyId) return
  const version = dialogVersion
  onCleanup(() => { dialogVersion += 1 })
  resetDialogState()
  void nextTick(() => {
    if (version === dialogVersion) targetButtons.value?.querySelector('button')?.focus()
  })
  void prepareDialog(version)
}, { immediate: true })
</script>
