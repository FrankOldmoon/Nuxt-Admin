import { ref, computed, watch, inject } from 'vue'
import type { Ref } from 'vue'

/** One entry of the vfiles tree (folder or file). */
export interface VfilesItem {
    id?: string
    label?: string
    type?: 'file' | 'folder' | string
    content?: string
    children?: VfilesItem[]
}

export interface VfilesConfig {
    items: VfilesItem[]
}

export interface VfilesNavItem {
    label: string
    icon: string
    _id?: string
    onSelect?: () => void
    children?: VfilesNavItem[]
}

interface NodeViewMeta {
    title?: string
    icon?: string
    hasSettings?: boolean
}

export interface VfilesIndexProps {
    node?: any
    updateAttributes?: (attrs: Record<string, any>) => void
    [key: string]: any
}

export function useVfilesIndex(props: VfilesIndexProps) {
    const { t } = useI18n()

    const showConfig = inject<Ref<boolean>>('nodeViewShowConfig', ref(false))
    const meta = inject<NodeViewMeta>('nodeViewMeta', {})

    meta.title = t('ueditor.vfiles')
    meta.icon = 'i-lucide-folder-tree'
    meta.hasSettings = true

    const parseConfig = (): VfilesConfig => {
        try {
            const raw = props.node?.attrs?.content
            if (raw) return JSON.parse(raw) as VfilesConfig
        } catch (_) { /* noop */ }
        return { items: [] }
    }
    const config = ref<VfilesConfig>(parseConfig())

    function onConfigChange(newConfig: VfilesConfig) {
        config.value = newConfig
        props.updateAttributes?.({ content: JSON.stringify(newConfig) })
    }

    // Preview mode
    const selectedId = ref<string | null>(null)
    const selectedFile = computed<VfilesItem | null>(() => {
        if (!selectedId.value) return null
        const find = (items: VfilesItem[]): VfilesItem | null => {
            for (const item of items) {
                if (item.id === selectedId.value && item.type === 'file') return item
                if (item.children) {
                    const found = find(item.children)
                    if (found) return found
                }
            }
            return null
        }
        return find(config.value.items || [])
    })

    const navItems = computed<VfilesNavItem[]>(() => {
        const build = (items: VfilesItem[]): VfilesNavItem[] => {
            return items.map((item) => {
                const navItem: VfilesNavItem = {
                    label: item.label || t('ueditor.vfilesUnnamed'),
                    icon: item.type === 'folder' ? 'i-lucide-folder' : 'i-lucide-file',
                    _id: item.id,
                    onSelect: () => {
                        if (item.type === 'file') selectedId.value = item.id ?? null
                    },
                }
                if (item.children && item.children.length) {
                    navItem.children = build(item.children)
                }
                return navItem
            })
        }
        return build(config.value.items || [])
    })

    // Debounced save when editing file content
    let saveTimer: ReturnType<typeof setTimeout> | null = null
    watch(() => selectedFile.value?.content, () => {
        if (saveTimer) clearTimeout(saveTimer)
        saveTimer = setTimeout(() => {
            const updateContent = (items: VfilesItem[]): boolean => {
                for (const item of items) {
                    if (item.id === selectedId.value && item.type === 'file') {
                        item.content = selectedFile.value?.content
                        return true
                    }
                    if (item.children && updateContent(item.children)) return true
                }
                return false
            }
            updateContent(config.value.items || [])
            props.updateAttributes?.({ content: JSON.stringify(config.value) })
        }, 800)
    }, { deep: true })

    return { t, showConfig, config, onConfigChange, navItems, selectedFile }
}
