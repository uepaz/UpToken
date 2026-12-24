<template>
  <div
    class="inline-flex items-center justify-center gap-1"
    @click.stop
    @mousedown.stop
  >
    <!-- 非 Token 计费模型（如纯按次或纯视频模型） -->
    <span
      v-if="isNonTokenOnlyModel"
      class="text-xs text-muted-foreground select-none"
      :title="t('models.multiplier.tokenPricingOnly')"
    >
      -
    </span>

    <!-- 后台首次加载官方目录中（且无本地基准快照） -->
    <span
      v-else-if="resolved.status === 'unbound' && onlineModelsLoading"
      class="inline-flex items-center justify-center h-7 w-14 text-muted-foreground"
      :title="t('models.multiplier.loadingCatalog')"
    >
      <Loader2 class="w-3.5 h-3.5 animate-spin" />
    </span>

    <!-- 已匹配/已绑定官方模型：点一下直接进入输入框编辑倍率 -->
    <template v-else-if="resolved.basePricing">
      <!-- 行内编辑输入框 -->
      <div
        v-if="editing"
        class="inline-flex items-center h-7 w-[78px] rounded-md border bg-background px-1.5 shadow-sm transition-colors"
        :class="inputError ? 'border-destructive ring-1 ring-destructive/40' : 'border-primary ring-1 ring-primary/30'"
      >
        <input
          ref="multiplierInputRef"
          v-model="draftValue"
          type="text"
          inputmode="decimal"
          autocomplete="off"
          spellcheck="false"
          class="w-full min-w-0 bg-transparent font-mono text-xs text-center outline-none text-foreground placeholder:text-muted-foreground/60"
          :aria-label="t('models.multiplier.inputAriaLabel', { name: model.display_name || model.name })"
          :data-testid="`model-multiplier-input-${variant}-${model.id}`"
          :placeholder="t('models.multiplier.inputPlaceholder')"
          @input="handleDraftInput"
          @keydown.enter.prevent="commitEdit('enter')"
          @keydown.esc.prevent="cancelEdit"
          @blur="handleInputBlur"
        >
        <span class="text-[11px] font-mono text-muted-foreground select-none shrink-0 ml-0.5">x</span>
      </div>

      <!-- 展示态（点击直接激活输入框） -->
      <button
        v-else
        type="button"
        class="inline-flex items-center justify-center gap-1 h-7 min-w-[56px] max-w-[82px] px-2 rounded-md border font-mono text-xs transition-colors cursor-text disabled:cursor-wait disabled:opacity-60"
        :class="pillClass"
        :disabled="saving"
        :title="triggerTooltip"
        :aria-label="t('models.multiplier.triggerAriaLabel', { name: model.display_name || model.name })"
        :data-testid="`model-multiplier-trigger-${variant}-${model.id}`"
        @click="startEditing"
      >
        <Loader2
          v-if="saving"
          class="w-3 h-3 animate-spin shrink-0"
        />
        <span
          v-else
          class="truncate"
        >
          {{ displayLabel }}
        </span>
      </button>

      <!-- 切换绑定的官方模型按钮 -->
      <Popover
        :open="bindPopoverOpen"
        @update:open="handleBindPopoverOpenChange"
      >
        <PopoverTrigger as-child>
          <button
            type="button"
            class="inline-flex items-center justify-center h-6 w-6 rounded text-muted-foreground/60 hover:text-foreground hover:bg-muted/70 opacity-45 group-hover:opacity-100 focus:opacity-100 transition-all shrink-0"
            :class="bindPopoverOpen ? 'opacity-100 bg-muted text-foreground' : ''"
            :disabled="saving"
            :title="t('models.multiplier.switchOfficialTitle')"
            :aria-label="t('models.multiplier.switchOfficialAriaLabel', { name: model.display_name || model.name })"
            :data-testid="`model-multiplier-switch-${variant}-${model.id}`"
            @mousedown.prevent
            @click.stop
          >
            <Link2 class="w-3 h-3" />
          </button>
        </PopoverTrigger>
        <PopoverContent
          align="center"
          side="bottom"
          :side-offset="6"
          :collision-padding="12"
          class="w-80 p-3"
          @open-auto-focus.prevent="focusBindSearchInput"
        >
          <div
            class="space-y-2.5"
            @click.stop
            @mousedown.stop
          >
            <div class="space-y-0.5">
              <div class="text-xs font-semibold text-foreground">
                {{ t('models.multiplier.bindTitle') }}
              </div>
              <div
                v-if="currentBindingLabel"
                class="text-[11px] text-muted-foreground truncate"
                :title="currentBindingLabel"
              >
                {{ t('models.multiplier.currentBinding', { target: currentBindingLabel }) }}
              </div>
              <div class="text-[11px] text-muted-foreground">
                {{ t('models.multiplier.bindHint') }}
              </div>
            </div>

            <div class="relative">
              <Search class="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground pointer-events-none" />
              <Input
                ref="bindSearchInputRef"
                v-model="bindSearchQuery"
                type="text"
                class="h-8 pl-8 pr-2.5 text-xs"
                :placeholder="t('models.multiplier.searchOfficialPlaceholder')"
                :data-testid="`model-multiplier-search-${variant}-${model.id}`"
              />
            </div>

            <div class="max-h-60 overflow-y-auto space-y-1 pr-0.5">
              <div
                v-if="onlineModelsLoading"
                class="flex items-center justify-center py-6 text-xs text-muted-foreground gap-1.5"
              >
                <Loader2 class="w-3.5 h-3.5 animate-spin" />
                <span>{{ t('models.multiplier.loadingCatalog') }}</span>
              </div>
              <div
                v-else-if="rankedOfficialCandidates.length === 0"
                class="py-6 text-center text-xs text-muted-foreground"
              >
                {{ t('models.multiplier.noOfficialMatch') }}
              </div>
              <button
                v-for="candidate in rankedOfficialCandidates"
                :key="onlinePricingKey(candidate)"
                type="button"
                class="w-full text-left rounded-md px-2 py-1.5 transition-colors hover:bg-muted/80 flex items-start justify-between gap-2"
                :class="isCurrentCandidate(candidate) ? 'bg-primary/10 ring-1 ring-primary/30' : ''"
                :data-testid="`model-multiplier-option-${candidate.providerId}-${candidate.modelId}`"
                @click="selectOfficialCandidate(candidate)"
              >
                <div class="flex items-start gap-2 min-w-0 flex-1">
                  <img
                    :src="getProviderLogoUrl(candidate.providerId)"
                    :alt="candidate.providerName"
                    class="w-4 h-4 mt-0.5 rounded-sm shrink-0 object-contain dark:invert"
                    @error="hideBrokenImage"
                  >
                  <div class="min-w-0 flex-1">
                    <div class="text-xs font-medium text-foreground truncate">
                      {{ candidate.modelName || candidate.modelId }}
                    </div>
                    <div class="text-[11px] text-muted-foreground font-mono truncate">
                      {{ candidate.providerName }} · {{ candidate.modelId }}
                    </div>
                  </div>
                </div>
                <div class="flex flex-col items-end shrink-0 gap-0.5">
                  <span class="text-[11px] font-mono text-muted-foreground whitespace-nowrap">
                    {{ formatCandidatePrice(candidate) }}
                  </span>
                  <Check
                    v-if="isCurrentCandidate(candidate)"
                    class="w-3 h-3 text-primary"
                  />
                </div>
              </button>
            </div>
          </div>
        </PopoverContent>
      </Popover>
    </template>

    <!-- 未匹配官方模型：点击搜索并绑定官方模型价格 -->
    <Popover
      v-else
      :open="bindPopoverOpen"
      @update:open="handleBindPopoverOpenChange"
    >
      <PopoverTrigger as-child>
        <button
          type="button"
          class="inline-flex items-center justify-center gap-1 h-7 px-2 rounded-md border border-dashed border-border/80 text-[11px] text-muted-foreground hover:text-foreground hover:border-primary/50 hover:bg-muted/40 transition-colors disabled:opacity-60"
          :disabled="saving"
          :title="t('models.multiplier.bindOfficialTooltip')"
          :data-testid="`model-multiplier-bind-${variant}-${model.id}`"
          @click.stop
        >
          <Loader2
            v-if="saving"
            class="w-3 h-3 animate-spin shrink-0"
          />
          <Link2
            v-else
            class="w-3 h-3 shrink-0"
          />
          <span>{{ t('models.multiplier.bindOfficial') }}</span>
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="center"
        side="bottom"
        :side-offset="6"
        :collision-padding="12"
        class="w-80 p-3"
        @open-auto-focus.prevent="focusBindSearchInput"
      >
        <div
          class="space-y-2.5"
          @click.stop
          @mousedown.stop
        >
          <div class="space-y-0.5">
            <div class="text-xs font-semibold text-foreground">
              {{ t('models.multiplier.bindTitle') }}
            </div>
            <div class="text-[11px] text-muted-foreground">
              {{ t('models.multiplier.bindHint') }}
            </div>
          </div>

          <div class="relative">
            <Search class="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground pointer-events-none" />
            <Input
              ref="bindSearchInputRef"
              v-model="bindSearchQuery"
              type="text"
              class="h-8 pl-8 pr-2.5 text-xs"
              :placeholder="t('models.multiplier.searchOfficialPlaceholder')"
              :data-testid="`model-multiplier-search-${variant}-${model.id}`"
            />
          </div>

          <div class="max-h-60 overflow-y-auto space-y-1 pr-0.5">
            <div
              v-if="onlineModelsLoading"
              class="flex items-center justify-center py-6 text-xs text-muted-foreground gap-1.5"
            >
              <Loader2 class="w-3.5 h-3.5 animate-spin" />
              <span>{{ t('models.multiplier.loadingCatalog') }}</span>
            </div>
            <div
              v-else-if="rankedOfficialCandidates.length === 0"
              class="py-6 text-center text-xs text-muted-foreground"
            >
              {{ t('models.multiplier.noOfficialMatch') }}
            </div>
            <button
              v-for="candidate in rankedOfficialCandidates"
              :key="onlinePricingKey(candidate)"
              type="button"
              class="w-full text-left rounded-md px-2 py-1.5 transition-colors hover:bg-muted/80 flex items-start justify-between gap-2"
              :data-testid="`model-multiplier-option-${candidate.providerId}-${candidate.modelId}`"
              @click="selectOfficialCandidate(candidate)"
            >
              <div class="flex items-start gap-2 min-w-0 flex-1">
                <img
                  :src="getProviderLogoUrl(candidate.providerId)"
                  :alt="candidate.providerName"
                  class="w-4 h-4 mt-0.5 rounded-sm shrink-0 object-contain dark:invert"
                  @error="hideBrokenImage"
                >
                <div class="min-w-0 flex-1">
                  <div class="text-xs font-medium text-foreground truncate">
                    {{ candidate.modelName || candidate.modelId }}
                  </div>
                  <div class="text-[11px] text-muted-foreground font-mono truncate">
                    {{ candidate.providerName }} · {{ candidate.modelId }}
                  </div>
                </div>
              </div>
              <span class="text-[11px] font-mono text-muted-foreground whitespace-nowrap shrink-0">
                {{ formatCandidatePrice(candidate) }}
              </span>
            </button>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { Check, Link2, Loader2, Search } from 'lucide-vue-next'
import type { GlobalModelResponse, TieredPricingConfig } from '@/api/endpoints/types'
import { getProviderLogoUrl, type ModelsDevModelItem } from '@/api/models-dev'
import { Input, Popover, PopoverContent, PopoverTrigger } from '@/components/ui'
import { useI18n } from '@/i18n'
import { FAST_PRICING_KEYS, fastPriceMultiplier } from './global-model-form-helpers'
import { matchesPricingSource, onlinePricingKey, type ModelsDevPricingSource } from '../composables/useModelsDevPricingSources'
import {
  formatModelPrice,
  getFirstTierPrice,
  hasTokenPricing,
  hasVideoPricing,
} from '../utils/globalModelPricing'
import { hideBrokenImage } from '../utils/modelsDevCatalog'
import {
  formatPriceMultiplier,
  parsePriceMultiplierInput,
  rankOfficialModelsForBinding,
  resolveOfficialPricingContext,
} from '../utils/modelPriceMultiplier'

const props = withDefaults(defineProps<{
  model: GlobalModelResponse
  onlineModels: ModelsDevModelItem[]
  onlineModelsLoading?: boolean
  saving?: boolean
  storedSource?: ModelsDevPricingSource | null
  variant?: 'desktop' | 'mobile'
}>(), {
  onlineModelsLoading: false,
  saving: false,
  storedSource: null,
  variant: 'desktop',
})

const emit = defineEmits<{
  'apply-multiplier': [payload: {
    model: GlobalModelResponse
    multiplier: number
    basePricing: TieredPricingConfig
    source: ModelsDevPricingSource | null
  }]
  'bind-official': [payload: {
    model: GlobalModelResponse
    onlineModel: ModelsDevModelItem
  }]
  'request-online-models': []
}>()

const { t } = useI18n()

const editing = ref(false)
const draftValue = ref('')
let draftEdited = false
const inputError = ref(false)
const multiplierInputRef = ref<HTMLInputElement | null>(null)

const bindPopoverOpen = ref(false)
const bindSearchQuery = ref('')
const bindSearchInputRef = ref<InstanceType<typeof Input> | HTMLInputElement | null>(null)
const pendingFocusEditAfterBind = ref(false)

const isNonTokenOnlyModel = computed(() => (
  !hasTokenPricing(props.model)
  && (hasVideoPricing(props.model) || Boolean(props.model.default_price_per_request))
))

const resolved = computed(() => (
  resolveOfficialPricingContext(props.model, props.onlineModels, props.storedSource)
))

const displayLabel = computed(() => {
  if (resolved.value.status === 'matched' && resolved.value.multiplier !== null) {
    return formatPriceMultiplier(resolved.value.multiplier)
  }
  return t('models.multiplier.custom')
})

const pillClass = computed(() => {
  if (resolved.value.status === 'custom' || resolved.value.multiplier === null) {
    return 'border-dashed border-border/80 bg-transparent text-muted-foreground hover:border-primary/50 hover:text-foreground hover:bg-muted/40'
  }
  const m = resolved.value.multiplier
  if (Math.abs(m - 1) <= 1e-6) {
    return 'border-border/70 bg-muted/30 text-foreground hover:border-primary/50 hover:bg-muted/60'
  }
  if (m < 1) {
    return 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:border-emerald-500/60 hover:bg-emerald-500/15'
  }
  return 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300 hover:border-amber-500/60 hover:bg-amber-500/15'
})

const currentBindingLabel = computed(() => {
  const source = resolved.value.source
  if (!source) return ''
  const targetModelId = source.model_id || props.model.name
  return `${source.provider_name} · ${targetModelId}`
})

const triggerTooltip = computed(() => {
  const basePricing = resolved.value.basePricing
  if (!basePricing) return ''
  const input = formatModelPrice(getFirstTierPrice({ default_tiered_pricing: basePricing }, 'input'))
  const output = formatModelPrice(getFirstTierPrice({ default_tiered_pricing: basePricing }, 'output'))
  const binding = currentBindingLabel.value
  const summary = binding
    ? t('models.multiplier.tooltipWithSource', { source: binding, input, output })
    : t('models.multiplier.tooltip', { input, output })
  const lines = [summary]
  for (const key of FAST_PRICING_KEYS) {
    const multiplier = fastPriceMultiplier(props.model.default_tiered_pricing, key)
    if (multiplier === undefined) continue
    if (key === 'ultrafast') {
      lines.push(`OpenAI Ultrafast × ${multiplier}`)
      continue
    }
    lines.push(t('models.multiplier.fastRate', {
      provider: key === 'fast' ? 'Claude' : 'OpenAI',
      multiplier,
    }))
  }
  return lines.join('\n')
})

const rankedOfficialCandidates = computed(() => (
  rankOfficialModelsForBinding(props.onlineModels, props.model.name, bindSearchQuery.value)
))

function isCurrentCandidate(candidate: ModelsDevModelItem): boolean {
  const source = resolved.value.source
  if (!source) return false
  return matchesPricingSource(candidate, source, props.model.name)
}

function formatCandidatePrice(candidate: ModelsDevModelItem): string {
  const input = formatModelPrice(getFirstTierPrice({ default_tiered_pricing: candidate.tieredPricing }, 'input'))
  const output = formatModelPrice(getFirstTierPrice({ default_tiered_pricing: candidate.tieredPricing }, 'output'))
  return `${input} / ${output}`
}

function startEditing() {
  if (props.saving || !resolved.value.basePricing) return
  draftValue.value = String(resolved.value.multiplier ?? 1)
  draftEdited = false
  inputError.value = false
  editing.value = true
  void nextTick(() => {
    multiplierInputRef.value?.focus()
    multiplierInputRef.value?.select()
  })
}

function handleDraftInput() {
  draftEdited = true
  inputError.value = false
}

function cancelEdit() {
  editing.value = false
  inputError.value = false
  draftValue.value = ''
}

function commitEdit(trigger: 'enter' | 'blur') {
  if (!editing.value || props.saving) return
  const basePricing = resolved.value.basePricing
  if (!basePricing || (trigger === 'blur' && !draftEdited)) {
    cancelEdit()
    return
  }

  const trimmed = draftValue.value.trim()
  if (!trimmed) {
    cancelEdit()
    return
  }

  const parsed = parsePriceMultiplierInput(trimmed)
  if (parsed === null) {
    if (trigger === 'enter') {
      inputError.value = true
    } else {
      cancelEdit()
    }
    return
  }

  // If currently matched with the exact same multiplier, no API write is needed.
  if (
    resolved.value.status === 'matched'
    && resolved.value.multiplier !== null
    && parsed === resolved.value.multiplier
  ) {
    cancelEdit()
    return
  }

  editing.value = false
  inputError.value = false
  emit('apply-multiplier', {
    model: props.model,
    multiplier: parsed,
    basePricing,
    source: resolved.value.source,
  })
}

function handleInputBlur() {
  if (!editing.value) return
  commitEdit('blur')
}

function handleBindPopoverOpenChange(open: boolean) {
  bindPopoverOpen.value = open
  if (open) {
    bindSearchQuery.value = ''
    if (props.onlineModels.length === 0 && !props.onlineModelsLoading) {
      emit('request-online-models')
    }
  }
}

function focusBindSearchInput() {
  void nextTick(() => {
    const target = bindSearchInputRef.value
    if (!target) return
    if (target instanceof HTMLInputElement) {
      target.focus()
    } else if ('$el' in target && target.$el instanceof HTMLElement) {
      const input = target.$el.matches('input')
        ? target.$el
        : target.$el.querySelector('input')
      if (input instanceof HTMLInputElement) {
        input.focus()
      }
    }
  })
}

function selectOfficialCandidate(candidate: ModelsDevModelItem) {
  bindPopoverOpen.value = false
  pendingFocusEditAfterBind.value = true
  emit('bind-official', {
    model: props.model,
    onlineModel: candidate,
  })
}

watch(() => props.saving, (saving, wasSaving) => {
  if (wasSaving && !saving && pendingFocusEditAfterBind.value) {
    pendingFocusEditAfterBind.value = false
    if (resolved.value.basePricing) {
      startEditing()
    }
  }
})
</script>
