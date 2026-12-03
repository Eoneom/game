import React, { useCallback, useEffect, useRef } from 'react'

const FOCUSABLE = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ')

/** Elements of `root` reachable with Tab, in document order. */
export const focusableIn = (root: HTMLElement): HTMLElement[] =>
  Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(element => !element.closest('[inert], [aria-hidden="true"]'))

interface DialogFocusOptions {
  /** Escape inside the dialog: closes it. The event stops there, so the shell does not close a panel too. */
  onEscape?: () => void
  /** Modal dialogs: Tab and Shift+Tab cycle inside. */
  trap?: boolean
  /** Where focus goes on close when the element that opened the dialog is gone (a closed menu, a re-rendered row). */
  returnFocusTo?: () => HTMLElement | null
}

/**
 * Focus management of dialogs and popups (accessibility pass, WCAG 2.4.3 / 2.1.2): remembers the element focused when
 * the dialog opened and gives focus back to it on close, unless the player already moved focus elsewhere. Returns the
 * `onKeyDown` handler for the dialog root (Escape, focus trap).
 */
export const useDialogFocus = (
  ref: React.RefObject<HTMLElement | null>,
  { onEscape, trap = false, returnFocusTo }: DialogFocusOptions = {}
): React.KeyboardEventHandler<HTMLElement> => {
  const returnRef = useRef(returnFocusTo)
  returnRef.current = returnFocusTo

  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const node = ref.current
    return () => {
      const active = document.activeElement
      const lost = !active || active === document.body || !active.isConnected || Boolean(node?.contains(active))
      if (!lost) return
      const target = opener && opener !== document.body && opener.isConnected ? opener : returnRef.current?.() ?? null
      target?.focus()
    }
  }, [ ref ])

  return useCallback((event: React.KeyboardEvent<HTMLElement>) => {
    if (event.key === 'Escape' && onEscape) {
      event.preventDefault()
      event.stopPropagation()
      onEscape()
      return
    }
    const root = ref.current
    if (!trap || event.key !== 'Tab' || !root) return
    const items = focusableIn(root)
    if (items.length === 0) {
      event.preventDefault()
      return
    }
    const first = items[0]
    const last = items[items.length - 1]
    const active = document.activeElement
    if (event.shiftKey && (active === first || !root.contains(active))) {
      event.preventDefault()
      last.focus()
    } else if (!event.shiftKey && (active === last || !root.contains(active))) {
      event.preventDefault()
      first.focus()
    }
  }, [ onEscape, trap, ref ])
}
