import { inject, provide, ref, shallowRef, type InjectionKey } from 'vue'
import { getModelsDevList, refreshModelsDevList, type ModelsDevModelItem } from '@/api/models-dev'

function createPricingCatalog() {
  const models = shallowRef<ModelsDevModelItem[]>([])
  const loading = ref(false)
  let pending: Promise<ModelsDevModelItem[]> | undefined
  let refreshing = false

  function load(refresh = false): Promise<ModelsDevModelItem[]> {
    if (pending && (!refresh || refreshing)) return pending
    if (!refresh && models.value.length) return Promise.resolve(models.value)

    // Finish any initial cache write before invalidating the API's cache.
    const initialLoad = pending
    loading.value = true
    refreshing = refresh
    const request = (async () => {
      if (initialLoad) await initialLoad.catch(() => undefined)
      const items = refresh ? await refreshModelsDevList(false) : await getModelsDevList(false)
      models.value = Array.isArray(items) ? items : []
      return models.value
    })().finally(() => {
      if (pending === request) {
        loading.value = false
        pending = undefined
      }
    })
    pending = request
    return request
  }

  return { models, loading, load }
}

const catalogKey: InjectionKey<ReturnType<typeof createPricingCatalog>> = Symbol('modelsDevPricingCatalog')

export function provideModelsDevPricingCatalog() {
  const catalog = createPricingCatalog()
  provide(catalogKey, catalog)
  return catalog
}

export function useModelsDevPricingCatalog() {
  return inject(catalogKey, createPricingCatalog, true)
}
