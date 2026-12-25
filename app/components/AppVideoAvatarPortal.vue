<template>
  <ClientOnly>
    <Teleport v-if="target && !playActive" :to="target">
      <Live2DAvatar :level="level" :status="status" :compact="true" />
    </Teleport>
  </ClientOnly>
</template>

<script setup lang="ts">
import Live2DAvatar from '~/components/chat/Live2DAvatar.vue'

const { target, level, status } = useVideoAvatarPortal()
const { active: playActive } = useDocPlay()
</script>
