import React, { useEffect, useMemo, useRef, useState } from 'react'
import classNames from 'classnames'
import { AttackMode, CombatStrategy, Coordinates, MovementAction, OutpostType, TechnologyCode } from '@eoneom/api-client'

import { Button } from '#ui/button'
import { LayoutPage } from '#ui/layout/page'
import { EmptyState } from '#ui/state'
import { formatCoordinates } from '#helpers/coordinates'
import { useNow } from '#hook/now'
import { useGetCity } from '#city/hooks'
import { useGetOutpost, useListOutposts } from '#outpost/hooks'
import { useCreateMovement, useGetMovement, useListTroops, useMovementCapacity } from '#troop/hooks'
import { usePosts } from '#movement/post/hooks'
import { useRedirectMovement } from '#movement/control/hooks'
import { useListTechnologies } from '#technology/hooks'
import { useMyAlliance } from '#alliance/hooks'
import { formatLocationLabel, useLocationDirectory } from '#movement/location-label'
import { describeDestination, useDestinationInfo } from '#movement/api/destination'
import { useMovementEstimate } from '#movement/api/estimate'
import { cellDistance } from '#movement/format'
import { MovementOrigin } from '#movement/navigation'
import {
  actionChoices,
  actionLabel,
  isCombatOrder,
  orderBlockers,
  resolveAction,
  restrictSelection,
} from '#movement/send/actions'
import { cargoLoad, cargoMaximums, fitCargo } from '#movement/send/cargo'
import { caravanAt, useWorldEvents } from '#world-event/hooks'
import { caravanCargo, caravanCargoMaximums, caravanRevenue } from '#world-event/caravan'
import { pushRecentTarget, readRecentTargets, RecentTarget } from '#movement/send/recent-targets'
import {
  EMPTY_CARGO,
  MOVEMENT_SEND_STEPS,
  MovementSendState,
  MovementSendStep,
  SendableAction,
  TroopSelection,
  hasDestination,
  isInterception,
  resolveStep,
  selectedTroopList,
} from '#movement/send/search'
import { MovementSendStepDestination } from '#movement/send/step-destination'
import { MovementSendStepOrder } from '#movement/send/step-order'
import { MovementSendStepSummary } from '#movement/send/step-summary'
import { MovementSendRecapPanel } from '#movement/send/recap-panel'
import { useWorldWreckage, wreckageAt, wreckageTotal } from '#map/wreckage'
import { formatGameTime } from '#ui/game-time'
import { useCellIntel } from '#map/hooks'
import { ATTACK_MODE_LABELS } from '#movement/send/attack-mode'

interface MovementSendWizardProps {
  origin: MovementOrigin
  /** URL-backed on the route, `useState`-backed in the map drawer (slice 044). Same shape as the parsed search params. */
  state: MovementSendState
  onStateChange: (next: MovementSendState, options: { push: boolean }) => void
  /** Route: navigate to the new movement. Drawer: show it and its arrow (044). */
  onSent: (movement_id: string) => void
  onCancel: () => void
  /** Route only: send from another own location (troops and cargo are dropped, they belong to the old one). */
  onOriginChange?: (origin: MovementOrigin, state: MovementSendState) => void
  /** Drawer: the recap renders below the steps instead of in the right details panel (steps 1 and 2 only). */
  layout?: 'page' | 'drawer'
  /** Map drawer: the planned path of the estimate (turn points), drawn on the map; `null` when there is none (slice 055). */
  onRouteChange?: (path: [number, number][] | null) => void
}

const STEP_LABELS: Record<MovementSendStep, string> = {
  destination: 'Destination',
  ordre: 'Ordre et troupes',
  recap: 'Récapitulatif',
}

const REMOVED_TROOPS_NOTICE = 'Les troupes non autorisées pour cet ordre ont été retirées.'
const LOCKED_TROOPS_REFUSED = 'Ces troupes ne peuvent pas recevoir cet ordre.'

const sameCell = (a: Coordinates | null, b: Coordinates | null): boolean =>
  Boolean(a && b && a.x === b.x && a.y === b.y)

/**
 * Send wizard (slice 045): 1 Destination, 2 Ordre et troupes, 3 Récapitulatif, then « Envoyer ». Every field lives
 * in `state`, so the route keeps it in the URL and the map drawer of slice 044 in local state.
 */
export const MovementSendWizard: React.FC<MovementSendWizardProps> = ({
  origin,
  state,
  onStateChange,
  onSent,
  onCancel,
  onOriginChange,
  layout = 'page',
  onRouteChange,
}) => {
  const now = useNow()
  const directory = useLocationDirectory()
  const cityId = origin.kind === 'city' ? origin.id : undefined
  const outpostId = origin.kind === 'outpost' ? origin.id : undefined
  const { data: city } = useGetCity(cityId)
  const { data: outpost } = useGetOutpost(outpostId)
  const troopQuery = useListTroops(cityId ? { cityId } : { outpostId: outpostId ?? '' })
  const { data: capacity } = useMovementCapacity()
  const { data: outposts } = useListOutposts()
  const { data: technologyList } = useListTechnologies()
  const { data: myAlliance } = useMyAlliance()
  const createMovement = useCreateMovement()
  const redirectMovement = useRedirectMovement()
  const [ notice, setNotice ] = useState<string | null>(null)
  // Slice 068: « Modifier » keeps the movement's troops and cargo; a post sends from its cell; « Intercepter » has no
  // destination step.
  const redirectQuery = useGetMovement(state.redirect)
  const redirected = state.redirect ? redirectQuery.data : undefined
  // The movement ended (arrival, halt, battle over) before the new order: nothing left to modify.
  const redirectEnded = Boolean(state.redirect) && redirectQuery.data === null
  const { data: posts } = usePosts()
  const fromPost = state.post ? posts?.find(post => post.id === state.post) : undefined
  const interception = isInterception(state)

  const espionageLevel = technologyList?.technologies.find(technology => technology.code === TechnologyCode.ESPIONAGE)?.level ?? 0
  const originCoordinates = redirected
    ? redirected.current?.coordinates ?? redirected.origin
    : fromPost?.coordinates ?? city?.coordinates ?? outpost?.coordinates ?? null
  const destination: Coordinates | null = !interception && hasDestination(state) ? { x: state.x, y: state.y } : null
  const destinationQuery = useDestinationInfo(destination)
  const destinationInfo = destinationQuery.data
  const kind = destinationInfo?.kind

  // « Récupérer » (slice 048): offered where the viewer knows of wreckage; a local pickup targets the origin's cell.
  const { data: knownWreckage } = useWorldWreckage()
  const wreckageEntry = wreckageAt(knownWreckage, destination)
  const local = sameCell(destination, originCoordinates)
  const allowLocal = Boolean(wreckageAt(knownWreckage, originCoordinates)) || state.action === MovementAction.COLLECT
  // Slice 049: a visible site turns the explore into an expedition.
  const site = destinationInfo?.site ?? null
  // Slice 053: an active merchant caravan on the destination offers « Vendre à la caravane ».
  const { data: worldEvents } = useWorldEvents()
  const caravanEvent = caravanAt(worldEvents?.current, destination)
  const caravan = caravanEvent?.caravan ?? null
  // Slice 065: a camp is refused on another player's land.
  const territory = destinationInfo?.territory ?? null
  const wreckageOptions = { wreckage_known: Boolean(wreckageEntry), local, site, caravan, territory }
  const stance = state.stance ?? 'careful'

  // Carriers reserved for the faction exchange (slice 035) or assigned to routes (slice 061) stay but cannot move.
  const available = useMemo(() => {
    if (redirected) return redirected.troops.filter(troop => troop.count > 0)
    if (fromPost) return fromPost.troops.filter(troop => troop.count > 0)
    return (troopQuery.data ?? [])
      .map(troop => ({ code: troop.code, count: Math.max(0, troop.count - (troop.exchange_reserved ?? 0) - (troop.route_reserved ?? 0)) }))
      .filter(troop => troop.count > 0)
  }, [ troopQuery.data, redirected, fromPost ])

  const action = interception
    ? MovementAction.INTERCEPT
    : resolveAction({ requested: state.action, kind, espionage_level: espionageLevel, ...wreckageOptions })
  const choices = interception
    ? [ { action: MovementAction.INTERCEPT as const, label: actionLabel(MovementAction.INTERCEPT) } ]
    : kind ? actionChoices({ kind, espionage_level: espionageLevel, requested: state.action, ...wreckageOptions }) : []

  // Counts clamped to what is available now, then to the troops the action accepts. A redirection moves them all.
  const selection: TroopSelection = useMemo(() => {
    if (redirected) return Object.fromEntries(available.map(troop => [ troop.code, troop.count ]))
    const clamped: TroopSelection = {}
    for (const { code, count } of selectedTroopList(state.troops)) {
      const max = available.find(troop => troop.code === code)?.count ?? 0
      if (Math.min(count, max) > 0) clamped[code] = Math.min(count, max)
    }
    return restrictSelection(clamped, action).selection
  }, [ state.troops, available, action, redirected ])
  const troops = selectedTroopList(selection)

  const isTransport = action === MovementAction.TRANSPORT
  const isCaravan = action === MovementAction.CARAVAN && caravan !== null
  const carriesCargo = isTransport || isCaravan
  const stock = fromPost
    ? fromPost.cargo
    : {
      plastic: city?.plastic ?? outpost?.plastic ?? 0,
      mushroom: city?.mushroom ?? outpost?.mushroom ?? 0,
      plasma: city?.plasma ?? outpost?.plasma ?? 0,
      // Outposts hold no water (slice 035).
      water: city?.water ?? 0,
    }

  const estimateQuery = useMovementEstimate(!redirectEnded && originCoordinates && (destination || interception) && troops.length
    ? {
      origin: originCoordinates,
      destination: destination ?? undefined,
      troops,
      resources: redirected ? redirected.resources : carriesCargo ? state.cargo : undefined,
      action,
      movement_id: redirected ? state.redirect : undefined,
      target_movement_id: interception ? state.target : undefined,
    }
    : null)
  const estimate = troops.length ? estimateQuery.data ?? undefined : undefined
  const plannedPath = estimate?.path ?? null
  const routeKey = plannedPath ? plannedPath.join(';') : ''
  useEffect(() => {
    onRouteChange?.(plannedPath)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the path is compared by its key, not by array identity.
  }, [ routeKey ])
  // eslint-disable-next-line react-hooks/exhaustive-deps -- clears the route once, on unmount.
  useEffect(() => () => onRouteChange?.(null), [])
  const transportCapacity = estimate?.transport_capacity ?? 0
  const fitted = carriesCargo ? fitCargo({ cargo: state.cargo, stock, capacity: transportCapacity }) : EMPTY_CARGO
  const cargo = redirected
    ? { ...EMPTY_CARGO, ...redirected.resources }
    : isCaravan && caravan ? caravanCargo({ cargo: fitted, caravan }) : fitted
  const load = cargoLoad(cargo)
  const blockers = redirected && action && restrictSelection(selection, action).removed
    ? [ LOCKED_TROOPS_REFUSED ]
    : orderBlockers({
      action,
      selection,
      cargo_load: load,
      transport_capacity: transportCapacity,
      // A redirection keeps its cargo, empty or not (slice 068 §5.2).
      empty_transport_allowed: Boolean(redirected) || kind === 'friendly' || kind === 'allied_city',
    })
  const strategy = state.strategy ?? CombatStrategy.BALANCED
  // Slice 070: « Piller » / « Occuper » toward a settlement; « Occuper » falls back to « Piller » when refused.
  const attackTarget = action === MovementAction.ATTACK ? estimate?.attack_target ?? null : null
  const attackMode: AttackMode = state.mode === 'occupy' && attackTarget?.occupation_allowed ? 'occupy' : 'raid'
  const sendsMode = Boolean(attackTarget?.settlement && !attackTarget.liberation)
  const attackModeLabel = attackTarget?.liberation ? 'Libérer' : sendsMode ? ATTACK_MODE_LABELS[attackMode] : null
  const targetIntel = useCellIntel(action === MovementAction.ATTACK && destination ? destination : null)
  // A redirection keeps its slot (slice 068 §5.1).
  const limitReached = !redirected && Boolean(capacity && capacity.used >= capacity.limit)

  // Step guard: once the data needed to judge is loaded, a step that cannot be shown falls back (URL replaced).
  const dataReady = (redirected || fromPost ? true : !troopQuery.isPending) && (!destination || !destinationQuery.isPending) && Boolean(originCoordinates)
  let step = resolveStep(state)
  if (dataReady && !interception && step !== 'destination' && ((local && !allowLocal) || !destinationInfo)) {
    step = 'destination'
  }
  if (dataReady && step === 'recap' && blockers.length > 0 && !estimateQuery.isFetching) {
    step = 'ordre'
  }
  useEffect(() => {
    if (!redirectEnded && state.step && state.step !== step) {
      onStateChange({ ...state, step }, { push: false })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- corrects the step only when the step or its correction changes.
  }, [ state.step, step ])

  // Keyboard and screen reader users land on the current step when the wizard opens and on every step change: the
  // « Suivant » or « Retour » button they pressed may be gone.
  const currentStepRef = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    currentStepRef.current?.focus({ preventScroll: true })
  }, [ step ])

  const [ player_id, setPlayerId ] = useState<string | null>(null)
  const [ recentTargets, setRecentTargets ] = useState<RecentTarget[]>([])
  useEffect(() => {
    const viewer = myAlliance?.viewer_player_id ?? null
    setPlayerId(viewer)
    setRecentTargets(viewer ? readRecentTargets(viewer) : [])
  }, [ myAlliance?.viewer_player_id ])

  const update = (patch: Partial<MovementSendState>) => onStateChange({ ...state, ...patch }, { push: false })
  // A preselected action (lone choice) is written to the state when the step changes.
  const goTo = (next: MovementSendStep) => onStateChange({ ...state, action: action ?? state.action, step: next }, { push: true })

  const changeAction = (next: SendableAction) => {
    const restricted = restrictSelection(state.troops, next)
    setNotice(restricted.removed ? REMOVED_TROOPS_NOTICE : null)
    update({
      action: next,
      troops: restricted.selection,
      cargo: next === MovementAction.TRANSPORT || next === MovementAction.CARAVAN ? state.cargo : EMPTY_CARGO,
      strategy: isCombatOrder(next) ? state.strategy : undefined,
    })
  }

  const send = () => {
    if (!originCoordinates || !action) return
    if (interception) {
      createMovement.mutate({
        action,
        origin: originCoordinates,
        troops,
        combat_strategy: strategy,
        target_movement_id: state.target,
      }, { onSuccess: data => data?.movement_id && onSent(data.movement_id) })
      return
    }
    if (!destination) return
    if (redirected) {
      redirectMovement.mutate({
        movement_id: state.redirect as string,
        destination,
        action,
        combat_strategy: isCombatOrder(action) ? strategy : undefined,
        site_stance: action === MovementAction.EXPLORE && site ? stance : undefined,
      }, { onSuccess: data => onSent(data.movement_id) })
      return
    }
    createMovement.mutate({
      action,
      origin: originCoordinates,
      destination,
      troops,
      resources: carriesCargo ? cargo : undefined,
      combat_strategy: isCombatOrder(action) ? strategy : undefined,
      ...(sendsMode ? { attack_mode: attackMode } : {}),
      site_stance: action === MovementAction.EXPLORE && site ? stance : undefined,
    }, {
      onSuccess: data => {
        if (player_id) {
          pushRecentTarget(player_id, { coordinates: destination, action, sent_at: Date.now() })
        }
        if (data?.movement_id) onSent(data.movement_id)
      },
    })
  }

  const originLabel = !originCoordinates
    ? '…'
    : redirected
      ? `Position actuelle ${formatCoordinates(originCoordinates)}`
      : fromPost ? `Troupes sur le terrain ${formatCoordinates(originCoordinates)}` : formatLocationLabel(originCoordinates, directory)
  const destinationLabel = destinationInfo ? describeDestination(destinationInfo) : null
  const currentActionLabel = action ? actionLabel(action, kind) : null
  const orderLine = interception
    ? `Intercepter — mouvement repéré depuis ${originLabel}`
    : destination && currentActionLabel
      ? `${redirected ? 'Nouvel ordre : ' : ''}${currentActionLabel} — ${destinationLabel ?? 'Case'} ${formatCoordinates(destination)} depuis ${originLabel}`
      : ''
  const title = redirected ? 'Modifier l\'ordre' : interception ? 'Intercepter' : 'Envoyer des troupes'
  const steps: readonly MovementSendStep[] = interception ? MOVEMENT_SEND_STEPS.filter(value => value !== 'destination') : MOVEMENT_SEND_STEPS

  const stepIndex = steps.indexOf(step)
  const canContinue = step === 'destination'
    ? Boolean(destination) && Boolean(destinationInfo) && (!local || allowLocal)
    : step === 'ordre' ? blockers.length === 0 : false

  const content = redirectEnded ? (
    <div className="space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="m-0 text-title text-amber">{'Modifier l\'ordre'}</h1>
        <Button variant="ghost" onClick={onCancel}>Annuler</Button>
      </header>
      <EmptyState>Ce mouvement est terminé : il ne peut plus être modifié.</EmptyState>
    </div>
  ) : (
    <div className="space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="m-0 text-title text-amber">{title}</h1>
        <Button variant="ghost" onClick={onCancel}>Annuler</Button>
      </header>

      <ol className="m-0 flex list-none flex-wrap gap-2 p-0" aria-label="Étapes">
        {steps.map((value, index) => {
          const current = value === step
          const done = index < stepIndex
          const label = `${index + 1} ${STEP_LABELS[value]}`
          return (
            <li key={value}>
              {done ? (
                <button
                  type="button"
                  className="rounded-sm border border-amber/40 px-3 py-1 text-caption uppercase tracking-wider text-amber hover:border-amber"
                  onClick={() => goTo(value)}
                >
                  {label}
                </button>
              ) : (
                <span
                  ref={current ? currentStepRef : undefined}
                  tabIndex={current ? -1 : undefined}
                  aria-current={current ? 'step' : undefined}
                  className={classNames(
                    'inline-block rounded-sm border px-3 py-1 text-caption uppercase tracking-wider',
                    current ? 'border-amber bg-chrome text-amber' : 'border-rust/40 text-label'
                  )}
                >
                  {label}
                </span>
              )}
            </li>
          )
        })}
      </ol>

      {step === 'destination' && (
        <MovementSendStepDestination
          origin={origin}
          originCoordinates={originCoordinates}
          directory={directory}
          destination={destination}
          destinationInfo={destinationInfo}
          destinationLoading={destinationQuery.isFetching}
          recentTargets={recentTargets}
          allowOrigin={allowLocal}
          now={now}
          onDestinationChange={next => update({ x: next?.x, y: next?.y })}
          onOriginChange={onOriginChange && !redirected && !fromPost
            ? next => onOriginChange(next, { ...state, troops: {}, cargo: EMPTY_CARGO })
            : undefined}
          onNext={() => goTo('ordre')}
        />
      )}

      {step === 'ordre' && (
        <MovementSendStepOrder
          kind={kind}
          choices={choices}
          action={action}
          onAction={changeAction}
          troops={available}
          selection={selection}
          onSelectionChange={next => {
            setNotice(null)
            update({ troops: next })
          }}
          notice={notice}
          cargo={cargo}
          cargoMax={isCaravan && caravan
            ? caravanCargoMaximums({ max: cargoMaximums({ cargo, stock, capacity: transportCapacity }), caravan })
            : cargoMaximums({ cargo, stock, capacity: transportCapacity })}
          showWater={(origin.kind === 'city' || Boolean(fromPost)) && !isCaravan}
          transportCapacity={transportCapacity}
          cargoLoad={load}
          onCargoChange={next => update({ cargo: next })}
          strategy={strategy}
          onStrategyChange={next => update({ strategy: next })}
          stance={action === MovementAction.EXPLORE && site ? stance : null}
          onStanceChange={next => update({ stance: next })}
          collect={action === MovementAction.COLLECT
            ? { capacity: transportCapacity, known_total: wreckageEntry ? wreckageTotal(wreckageEntry.wreckage) : null }
            : null}
          blockers={blockers}
          locked={Boolean(redirected)}
          attackTarget={redirected ? null : attackTarget}
          attackMode={attackMode}
          onAttackModeChange={next => update({ mode: next })}
        />
      )}

      {step === 'recap' && action && (
        <MovementSendStepSummary
          orderLine={orderLine}
          action={action}
          troops={troops}
          cargo={cargo}
          strategy={strategy}
          distance={originCoordinates && destination ? cellDistance(originCoordinates, destination) : 0}
          estimate={estimate}
          espionageLevel={espionageLevel}
          caravanRevenue={isCaravan && caravan ? caravanRevenue({ cargo, caravan }) : null}
          wreckageNote={action === MovementAction.COLLECT && wreckageEntry
            ? wreckageEntry.visible || wreckageEntry.seen_at === null
              ? 'Premier arrivé, premier servi.'
              : `Épaves vues ${formatGameTime(wreckageEntry.seen_at, now)} : la quantité a pu changer.`
            : null}
          warnings={{
            isTemporaryOutpost: outpost?.type === OutpostType.TEMPORARY,
            troops: available,
            selectedTroops: selection,
            destinationCapacityExceeded: isTransport && Boolean(estimate?.destination_capacity_exceeded),
            movementLimitReached: limitReached,
            outpostLimitReached: action === MovementAction.BASE && kind === 'empty'
              && Boolean(outposts && outposts.outposts.length >= outposts.count_limit),
            spy: action === MovementAction.SPY,
            waterToOutpost: isTransport && cargo.water > 0 && kind === 'own_outpost',
            expedition: action === MovementAction.EXPLORE && site
              ? {
                transport_capacity: estimate?.transport_capacity ?? null,
                already_visited: site.kind === 'public' && site.visited_by_me,
              }
              : null,
          }}
          capacity={capacity}
          limitReached={limitReached || Boolean(action === MovementAction.EXPLORE && site?.kind === 'public' && site.visited_by_me)}
          sending={createMovement.isPending || redirectMovement.isPending}
          onSend={send}
          sendLabel={redirected ? 'Modifier l\'ordre' : 'Envoyer'}
          attackModeLabel={redirected ? null : attackModeLabel}
          knownMilitia={targetIntel.data?.militia ?? null}
        />
      )}

      <footer className="flex items-center justify-between gap-2 border-t border-rust/40 pt-3">
        {stepIndex > 0
          ? <Button variant="ghost" onClick={() => goTo(steps[stepIndex - 1])}>Retour</Button>
          : <span />}
        {step !== 'recap' && (
          <Button disabled={!canContinue} onClick={() => goTo(steps[stepIndex + 1])}>Suivant</Button>
        )}
      </footer>
    </div>
  )

  // Step 3 is the full summary (order line, troops, cargo, strategy, arrival, movement cap): no side recap there.
  const recap = step === 'recap' || redirectEnded ? null : (
    <MovementSendRecapPanel
      originLabel={originLabel}
      destination={destination}
      destinationLabel={destinationLabel}
      action={action}
      actionLabel={currentActionLabel}
      troops={troops}
      cargo={cargo}
      strategy={strategy}
      durationSeconds={estimate ? estimate.duration : null}
      capacity={capacity}
    />
  )

  if (layout === 'drawer') {
    return (
      <div className="space-y-4">
        {content}
        {recap && <div className="border-t border-rust/40 pt-3">{recap}</div>}
      </div>
    )
  }

  return <LayoutPage details={recap}>{content}</LayoutPage>
}
