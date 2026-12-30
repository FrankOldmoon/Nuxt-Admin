export default defineAppConfig({
  ui: {
    colors: {
      primary: 'green',
      neutral: 'slate'
    },
    // Base design system defaults (previously injected by the igclass module).
    button: {
      slots: {
        base: 'rounded-full font-semibold inline-flex items-center disabled:cursor-not-allowed aria-disabled:cursor-not-allowed disabled:opacity-75 aria-disabled:opacity-75 transition-all duration-150'
      },
      compoundVariants: [
        { color: 'primary', variant: 'solid', class: 'text-white shadow-sm hover:shadow-md bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-600 hover:to-teal-600' },
        { color: 'secondary', variant: 'solid', class: 'text-white shadow-sm hover:shadow-md bg-gradient-to-r from-violet-500 to-fuchsia-500 hover:from-violet-600 hover:to-fuchsia-600' },
        { color: 'success', variant: 'solid', class: 'text-white shadow-sm hover:shadow-md bg-gradient-to-r from-green-500 to-emerald-500 hover:from-green-600 hover:to-emerald-600' },
        { color: 'info', variant: 'solid', class: 'text-white shadow-sm hover:shadow-md bg-gradient-to-r from-sky-500 to-blue-600 hover:from-sky-600 hover:to-blue-700' },
        { color: 'warning', variant: 'solid', class: 'text-white shadow-sm hover:shadow-md bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600' },
        { color: 'error', variant: 'solid', class: 'text-white shadow-sm hover:shadow-md bg-gradient-to-r from-rose-500 to-pink-600 hover:from-rose-600 hover:to-pink-700' }
      ]
    },
    card: {
      slots: { root: 'rounded-2xl overflow-hidden shadow-sm' }
    },
    badge: {
      slots: { base: 'font-medium inline-flex items-center rounded-full' }
    }
  }
})
