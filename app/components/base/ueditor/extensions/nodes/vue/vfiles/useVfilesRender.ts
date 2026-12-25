import { ref, computed, watch } from 'vue'

interface VfilesItem {
    id?: string
    label?: string
    type?: 'file' | 'folder' | string
    content?: string
    children?: VfilesItem[]
}

interface VfilesConfig {
    items: VfilesItem[]
}

interface VfilesNavItem {
    label: string
    icon: string
    onSelect?: () => void
    active?: boolean
    defaultOpen?: boolean
    children?: VfilesNavItem[]
}

export interface VfilesRenderProps {
    node?: any
}

export function useVfilesRender(props: VfilesRenderProps) {
    const { t } = useI18n()

    const config = computed<VfilesConfig>(() => {
        try {
            const raw = props.node?.attrs?.content
            if (raw) return JSON.parse(raw) as VfilesConfig
        } catch (_) { /* noop */ }
        return { items: [] }
    })

    const selectedId = ref<string | null>(null)

    // Auto-select the first file
    watch(() => config.value.items, (items) => {
        if (!selectedId.value && items && items.length) {
            const findFirstFile = (nodes: VfilesItem[]): string | null => {
                for (const n of nodes) {
                    if (n.type === 'file' && n.id) return n.id
                    if (n.children) {
                        const f = findFirstFile(n.children)
                        if (f) return f
                    }
                }
                return null
            }
            selectedId.value = findFirstFile(items)
        }
    }, { immediate: true })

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

    function containsActive(items: VfilesItem[]): boolean {
        return items.some(i => i.id === selectedId.value || (i.children && containsActive(i.children)))
    }

    const navItems = computed<VfilesNavItem[]>(() => {
        const build = (items: VfilesItem[]): VfilesNavItem[] => {
            return items.map((item) => {
                const navItem: VfilesNavItem = {
                    label: item.label || t('ueditor.vfilesUnnamed'),
                    icon: item.type === 'folder' ? 'i-lucide-folder' : 'i-lucide-file',
                }
                if (item.type === 'file') {
                    navItem.onSelect = () => { selectedId.value = item.id ?? null }
                    if (item.id === selectedId.value) navItem.active = true
                }
                if (item.children && item.children.length) {
                    navItem.children = build(item.children)
                    if (containsActive(item.children)) {
                        navItem.defaultOpen = true
                    }
                }
                return navItem
            })
        }
        return build(config.value.items || [])
    })

    return { navItems, selectedFile }
}
