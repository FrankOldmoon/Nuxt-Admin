import { rememberDialogClick } from '~/composables/useDialogOpeningClick'

export default defineNuxtPlugin(({ vueApp }) => {
  // Capture also sees triggers in teleported tables and components mounted by the click.
  document.addEventListener('click', rememberDialogClick, true)
  vueApp.onUnmount(() => document.removeEventListener('click', rememberDialogClick, true))
})
