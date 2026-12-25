import { ref, onMounted } from 'vue'

interface VfilesItem {
    id?: string
    label?: string
    type?: string
    content?: string
    children?: VfilesItem[]
}

export interface VfilesEditProps {
    config?: { items?: VfilesItem[] } | Record<string, any>
}

interface EditItem {
    id: string
    label: string
    type: string
    content: string
    depth: number
}

interface TreeItem {
    id?: string
    label?: string
    type?: string
    content?: string
    children?: TreeItem[]
}

export function useVfilesEdit(props: VfilesEditProps, emit: (event: string, ...args: any[]) => void) {
    const { t } = useI18n()

    const editItems = ref<EditItem[]>([])
    let idCounter = 0

    function rebuildEditItems() {
        editItems.value = []
        // First scan the max sequence number of existing numeric ids (like n0, n1) to avoid conflicts between new items and old ids
        let maxNum = -1
        function scanMax(items: VfilesItem[]) {
            for (const item of items) {
                if (item.id) {
                    const m = /^n(\d+)$/.exec(item.id)
                    if (m && m[1]) maxNum = Math.max(maxNum, parseInt(m[1], 10))
                }
                if (item.children && item.children.length) scanMax(item.children)
            }
        }
        const sourceItems = (props.config?.items ?? []) as VfilesItem[]
        scanMax(sourceItems)
        if (maxNum + 1 > idCounter) idCounter = maxNum + 1

        // Regenerate missing or duplicate ids during rebuild to ensure uniqueness
        const seenIds = new Set<string>()
        function walk(items: VfilesItem[], depth: number) {
            for (const item of items) {
                let id = item.id
                if (!id || seenIds.has(id)) {
                    id = `n${idCounter++}`
                }
                seenIds.add(id)
                editItems.value.push({
                    id,
                    label: item.label || '',
                    type: item.type || 'file',
                    content: item.content || '',
                    depth,
                })
                if (item.children && item.children.length) {
                    walk(item.children, depth + 1)
                }
            }
        }
        walk(sourceItems, 0)
    }

    function buildTree(): TreeItem[] {
        const items = JSON.parse(JSON.stringify(editItems.value)) as EditItem[]
        const root: TreeItem = { children: [] }
        const stack: TreeItem[] = [root]
        for (const node of items) {
            while (stack.length > node.depth + 1) stack.pop()
            const parent = stack[stack.length - 1]
            if (!parent) continue
            const item: TreeItem = { id: node.id, label: node.label, type: node.type }
            if (node.type === 'file') item.content = node.content
            else item.children = []
            parent.children?.push(item)
            if (node.type === 'folder') stack.push(item)
        }
        return root.children ?? []
    }

    function apply() {
        const items = buildTree()
        emit('update:config', { items })
        emit('close')
    }

    function addItem(type: string) {
        editItems.value.push({ id: `n${idCounter++}`, label: '', type, content: '', depth: 0 })
    }
    function addChild(parentNode: EditItem, type: string) {
        const idx = editItems.value.indexOf(parentNode)
        editItems.value.splice(idx + 1, 0, { id: `n${idCounter++}`, label: '', type, content: '', depth: parentNode.depth + 1 })
    }
    function removeItem(idx: number) {
        const node = editItems.value[idx]
        if (!node) return
        const removedDepth = node.depth
        editItems.value.splice(idx, 1)
        while (idx < editItems.value.length && (editItems.value[idx]?.depth ?? 0) > removedDepth) {
            editItems.value.splice(idx, 1)
        }
    }
    function moveItem(idx: number, dir: number) {
        const newIdx = idx + dir
        if (newIdx < 0 || newIdx >= editItems.value.length) return
        const node = editItems.value[idx]
        const target = editItems.value[newIdx]
        if (!node || !target) return
        if (dir > 0 && target.depth > node.depth) return
        const items = editItems.value
        const moved = items.splice(idx, 1)[0]
        if (moved) items.splice(newIdx, 0, moved)
    }

    // Rebuild editItems from config on component mount
    onMounted(() => {
        rebuildEditItems()
    })

    return { t, editItems, apply, addItem, addChild, removeItem, moveItem }
}
