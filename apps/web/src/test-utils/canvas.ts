interface Call {
  name: string
  args: unknown[]
  alpha: unknown
  dash: unknown
}

/**
 * Canvas 2D stand-in for the Konva `sceneFunc` of the map layers: every call with its arguments, the alpha and the dash
 * pattern in force. Pass `context` to the scene function.
 */
export const recordingContext = () => {
  const calls: Call[] = []
  const state: Record<string | symbol, unknown> = { globalAlpha: 1, dash: [] }
  const saved: { alpha: unknown, dash: unknown }[] = []
  const raw = new Proxy(state, {
    get: (target, property) => {
      if (property === 'measureText') return () => ({ width: 24 })
      if (property === 'setLineDash') return (dash: number[]) => { target.dash = dash }
      if (property in target) return target[property]
      return (...args: unknown[]) => {
        if (property === 'save') saved.push({ alpha: target.globalAlpha, dash: target.dash })
        if (property === 'restore') {
          const previous = saved.pop()
          target.globalAlpha = previous?.alpha
          target.dash = previous?.dash
        }
        calls.push({ name: String(property), args, alpha: target.globalAlpha, dash: target.dash })
      }
    },
    set: (target, property, value) => {
      target[property] = value
      return true
    },
  })
  const named = (name: string) => calls.filter(call => call.name === name)
  return { context: { _context: raw }, calls, named, state, texts: () => named('fillText').map(call => call.args[0]) }
}
