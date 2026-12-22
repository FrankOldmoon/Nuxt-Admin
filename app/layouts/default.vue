<template>
  <div :class="{ 'doc-play-layout': playActive }">
    <AppHeader v-if="!playActive" />

    <UMain>
      <slot />
    </UMain>

    <template v-if="!playActive">
      <USeparator icon="i-simple-icons-nuxtdotjs" />
      <AppFooter />
    </template>
  </div>
</template>

<script setup lang="ts">
const { active: playActive } = useDocPlay()
</script>
