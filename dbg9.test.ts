// Use tsx with tsconfig path? Try to import via relative trick:
// copy the exact functions from useIgclassMarkdown by regex-extracting collapseBlockBlankLines block is messy.
// Alternative: test markdownToTiptap on the exact string after collapse we simulated earlier -> 1 image.
// The browser shows 2 nodes: one inline image inside paragraph + one block-level image sibling.
// Where could a second node come from? normalizeRenderTree? It only merges text.
// Check useNodeDispatcher for image handling maybe renders node again.
