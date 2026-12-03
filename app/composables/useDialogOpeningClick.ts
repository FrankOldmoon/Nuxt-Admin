import { watch } from 'vue'

interface OpeningClick {
  x: number
  y: number
  time: number
}

let lastClick: OpeningClick | undefined

export function rememberDialogClick(event: MouseEvent) {
  // Keyboard activation has no physical second click to guard.
  lastClick = event.button === 0 && event.detail > 0
    ? { x: event.clientX, y: event.clientY, time: performance.now() }
    : undefined
}

export function useDialogOpeningClick(open: () => boolean | undefined) {
  let openingClick: OpeningClick | undefined
  watch(open, (shown) => {
    openingClick = shown ? lastClick : undefined
  }, { immediate: true, flush: 'sync' })

  return {
    onPointerDownOutside(event: CustomEvent<{ originalEvent: PointerEvent }>) {
      const click = openingClick
      openingClick = undefined
      const pointer = event.detail.originalEvent
      // The second press lands on the newly mounted overlay at the trigger's position.
      if (click && pointer.button === 0 && performance.now() - click.time <= 650
        && Math.abs(pointer.clientX - click.x) <= 6 && Math.abs(pointer.clientY - click.y) <= 6) {
        event.preventDefault()
      }
    }
  }
}
