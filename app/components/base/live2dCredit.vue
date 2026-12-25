<template>
  <span class="live2d-credit">{{ text }}</span>
</template>

<script setup lang="ts">
/**
 * Required copyright notice for the Live2D sample model (Free Material License).
 * Long form is used where a readable description is available; short form is
 * used in compact overlays/panels with limited space.
 */
const props = withDefaults(defineProps<{
  short?: boolean
}>(), {
  short: false
})

const LONG_NOTICE = 'This content uses sample data owned and copyrighted by Live2D Inc. The sample data are utilized in accordance with terms and conditions set by Live2D Inc. This content itself is created at the author’s sole discretion.'
const SHORT_NOTICE = 'This content uses sample data owned and copyrighted by Live2D Inc.'

const text = computed(() => (props.short ? SHORT_NOTICE : LONG_NOTICE))
</script>

<style scoped>
.live2d-credit {
  display: block;
  font-size: inherit;
  line-height: inherit;
  color: inherit;
  opacity: 0.85;
}
</style>
