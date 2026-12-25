<script setup lang="ts">
import Live2DCredit from '~/components/base/live2dCredit.vue'

const { t } = useI18n()
const requestUrl = useRequestURL()
const requestHeaders = useRequestHeaders(['host', 'x-forwarded-host'])
const normalizedHost = computed(() => {
  const hostname = (requestHeaders?.['x-forwarded-host'] || requestHeaders?.host || requestUrl?.hostname || '')
    .split(',')[0]
    ?.trim()
    .replace(/:\d+$/, '')
    .toLowerCase() ?? ''
  return hostname
})
const showWorkbaoIcp = computed(() => {
  const hostname = normalizedHost.value
  return hostname === 'workbao.cn' || hostname === 'www.workbao.cn'
})
</script>

<template>
  <UFooter>
    <template #left>
      <div class="flex flex-col gap-1">
        <div class="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted">
          <span class="font-semibold text-highlighted">IgClass</span>
          <span aria-hidden="true">·</span>
          <span>{{ t('footer.tagline') }}</span>
        </div>
        <Live2DCredit class="max-w-3xl text-[11px] leading-4 text-dimmed" />
      </div>
    </template>
    <a
      v-if="showWorkbaoIcp"
      data-testid="workbao-icp"
      href="https://beian.miit.gov.cn/"
      target="_blank"
      rel="noopener noreferrer"
      class="text-xs text-muted transition-colors hover:text-default"
    >
      粤ICP备2023060418号-3
    </a>
    <template #right>
      <p class="text-sm text-muted">
        © {{ new Date().getFullYear() }} IgClass
      </p>
    </template>
  </UFooter>
</template>
