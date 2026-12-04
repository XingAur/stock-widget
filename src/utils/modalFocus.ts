const FOCUSABLE_SELECTOR = [
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  'a[href]',
  '[tabindex]:not([tabindex="-1"])'
].join(',')

function isElementVisible(element: HTMLElement): boolean {
  if (element.hidden || element.getAttribute('aria-hidden') === 'true') {
    return false
  }
  if (element.style?.display === 'none' || element.style?.visibility === 'hidden') {
    return false
  }
  if (typeof element.closest === 'function' && element.closest('[hidden], [aria-hidden="true"]')) {
    return false
  }
  return true
}

function getFocusableElements(container: HTMLElement | null): HTMLElement[] {
  if (!container) return []
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(isElementVisible)
}

function matchesSelector(element: HTMLElement, selector: string): boolean {
  return typeof element.matches === 'function' && element.matches(selector)
}

export function focusFirstModalControl(container: HTMLElement | null): void {
  const focusable = getFocusableElements(container)
  if (focusable.length === 0) {
    container?.focus?.()
    return
  }

  const preferred =
    focusable.find((el) => matchesSelector(el, '[autofocus], [data-autofocus]')) ??
    focusable.find((el) => matchesSelector(el, 'input, select, textarea')) ??
    focusable.find((el) => !matchesSelector(el, '.cl-close')) ??
    focusable[0]

  preferred.focus()
}

export function trapModalFocus(event: KeyboardEvent, container: HTMLElement | null): void {
  if (event.key !== 'Tab' || !container) return

  const focusable = getFocusableElements(container)
  if (focusable.length === 0) {
    event.preventDefault()
    container.focus()
    return
  }

  const first = focusable[0]
  const last = focusable[focusable.length - 1]
  const active = document.activeElement
  const inside = active !== null && typeof container.contains === 'function'
    ? container.contains(active as Node)
    : focusable.includes(active as HTMLElement)

  if (event.shiftKey && (active === first || active === container || !inside)) {
    event.preventDefault()
    last.focus()
  } else if (!event.shiftKey && (active === last || !inside)) {
    event.preventDefault()
    first.focus()
  }
}
