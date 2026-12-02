/**
 * Session-scoped chat component catalog, with optional SSR loading.
 *
 * `GET /api/agent/components` is the authority for which ids exist and which
 * interactions the current actor may use. While the request is in flight (or
 * if it fails) `loaded` is false and the renderer falls back to the local map,
 * so chat never breaks because the catalog is temporarily unavailable.
 */
export interface AgentComponentEntry {
  id: string
  version?: string
  label: string
  description?: string
  propsHint?: string
  appsPath?: string
  interactions: {
    detail: boolean
    edit: boolean
  }
  editPermission?: string
}

export function useAgentComponents(options: { server?: boolean } = {}) {
  const requestFetch = useRequestFetch()
  const { user } = useAuth()
  const actor = computed(() => JSON.stringify([
    user.value?.id ?? null,
    user.value?.role?.id ?? null,
    [...(user.value?.role?.permissions ?? [])].sort()
  ]))
  const result = useAsyncData(
    () => `agent:components:${actor.value}`,
    async (_nuxtApp, { signal }) => {
      const scope = actor.value
      const response = user.value
        ? await requestFetch<{ components: AgentComponentEntry[] }>('/api/agent/components', { signal })
        : { components: [] }
      return { actor: scope, components: response.components }
    },
    { server: options.server ?? false }
  )

  const { data, pending, error, status, refresh } = result
  const ready = result.then(() => undefined)
  // Nuxt may retain the old key's data while fetching a new key. Never show
  // another actor's catalog, even during that interval.
  const components = computed(() => data.value?.actor === actor.value ? data.value.components : [])
  const loaded = computed(() => status.value === 'success' && data.value?.actor === actor.value && !error.value)
  const byId = computed<Record<string, AgentComponentEntry>>(() => {
    const map: Record<string, AgentComponentEntry> = {}
    for (const component of components.value) map[component.id] = component
    return map
  })

  function can(id: string, action: 'detail' | 'edit'): boolean {
    return byId.value[id]?.interactions?.[action] === true
  }

  return { components, byId, loaded, pending, error, can, refresh, ready }
}
