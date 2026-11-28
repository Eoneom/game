import React from 'react'

import { MovementSendWizard } from '#movement/send'
import {
  MovementSendSearch,
  MovementSendState,
  parseMovementSendSearch,
  resolveStep,
  serializeMovementSendState,
} from '#movement/send/search'
import {
  MovementOrigin,
  movementListPath,
  movementSendPath,
  usePathNavigate,
} from '#movement/navigation'
import { formatDetail } from '#ui/shell/detail'

/**
 * `x` / `y` are also the world's view on every route (slice 057), kept across panels: they mean a destination only
 * next to a `step` or an `action`, which every link with a destination carries and the wizard always writes.
 */
const sendStateOf = (search: MovementSendSearch): MovementSendState => {
  const state = parseMovementSendSearch(search as Record<string, unknown>)
  return search.step || search.action ? state : { ...state, x: undefined, y: undefined }
}

const withStep = (state: MovementSendState): MovementSendState => ({ ...state, step: state.step ?? resolveStep(state) })

interface Props {
  origin: MovementOrigin
  search: MovementSendSearch
}

/** URL host of the send wizard (main panel): search params ↔ wizard state, router navigation for send, cancel and origin. */
export const MovementSendRoute: React.FC<Props> = ({ origin, search }) => {
  const navigate = usePathNavigate()
  const sendPath = movementSendPath(origin)

  return (
    <MovementSendWizard
      origin={origin}
      state={sendStateOf(search)}
      onStateChange={(next, { push }) => navigate({
        to: sendPath,
        search: serializeMovementSendState(withStep(next)) as Record<string, unknown>,
        replace: !push,
      })}
      onSent={movement_id => navigate({ to: movementListPath(origin), search: { tab: 'sortants', detail: formatDetail('movement', movement_id) } })}
      onCancel={() => navigate({ to: movementListPath(origin), search: { tab: 'sortants' } })}
      onOriginChange={(next, state) => navigate({
        to: movementSendPath(next),
        search: serializeMovementSendState(withStep(state)) as Record<string, unknown>,
      })}
    />
  )
}
