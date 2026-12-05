// jest-dom adds custom jest matchers for asserting on DOM nodes.
// allows you to do things like:
// expect(element).toHaveTextContent(/react/i)
// learn more: https://github.com/testing-library/jest-dom
import '@testing-library/jest-dom'

// Node 25+ has an experimental global `localStorage` / `sessionStorage` that is undefined without
// `--localstorage-file`; it shadows jsdom's storage, so `window.localStorage` is undefined under Node 26 (not under the
// Node 24 of CI). Put jsdom's own storage back when the global one is unusable.
const jsdomWindow = (globalThis as unknown as { jsdom?: { window: Window } }).jsdom?.window
for (const key of [ 'localStorage', 'sessionStorage' ] as const) {
  const current = (globalThis as unknown as Record<string, Storage | undefined>)[key]
  if (typeof current?.getItem !== 'function' && jsdomWindow) {
    Object.defineProperty(globalThis, key, {
      value: jsdomWindow[key],
      configurable: true,
      writable: true,
    })
  }
}
