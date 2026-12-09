import React from 'react'
import { Link } from '@tanstack/react-router'
import { TechnologyCode } from '@eoneom/api-client'

import { LayoutPage } from '#ui/layout/page'
import { LayoutDetailsEmpty } from '#ui/layout/details/empty'
import { useNow } from '#hook/now'
import {
  troopKeys,
  useGetMovement,
  useListIncomingMovements,
  useListMovements,
  useMovementCapacity,
} from '#troop/hooks'
import { useListTechnologies } from '#technology/hooks'
import { MovementDetails } from '#movement/details'
import { IncomingMovementDetails } from '#movement/incoming/details'
import { MovementCapacityReadout } from '#movement/capacity'
import { useLocationDirectory } from '#movement/location-label'
import {
  DEFAULT_MOVEMENT_SORT,
  DEFAULT_MOVEMENT_TAB,
  MovementListSearch,
  MovementTab,
  OwnMovementTab,
  movementsOfTab,
} from '#movement/list/sort'
import { MovementTabs, movementTabId, movementTabPanelId } from '#movement/list/tabs'
import { IncomingMovementTable, MovementTable } from '#movement/list/table'
import { useArrivalRefetch } from '#movement/list/arrival-refetch'
import {
  MovementOrigin,
  movementListPath,
  movementOriginOf,
  movementSendPath,
  usePathNavigate,
} from '#movement/navigation'
import { detailIdOf, formatDetail } from '#ui/shell/detail'
import { useListRoutes } from '#route/hooks'
import { RouteTable } from '#route/table'
import { RouteDetails } from '#route/details'
import { RouteForm, parseRouteEndpointKey } from '#route/form'
import { usePosts } from '#movement/post/hooks'
import { PostList } from '#movement/post/list'
import { useOccupations } from '#occupation/hooks'
import { OccupationList } from '#occupation/occupation-card'

const AnyLink = Link as React.ComponentType<{
  to: string
  search?: Record<string, string>
  className?: string
  children: React.ReactNode
}>

const LIST_REFETCH_MS = 30_000

const primaryLinkClass = 'neon-amber motion-safe-neon inline-block rounded-sm border border-copper bg-copper/30 px-3 py-2 text-meta font-semibold uppercase tracking-wide text-amber hover:bg-copper/50'
const textLinkClass = 'text-amber underline-offset-2 hover:underline'

type MovementPageProps = (
  | { cityId: string; outpostId?: never }
  | { cityId?: never; outpostId: string }
) & {
  /** List params and the shell's `detail=movement:<id>` / `incoming:<id>` (slice 057). */
  search: MovementListSearch & { detail?: string }
}

const EmptyState: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="flex flex-col items-start gap-3 px-2 py-6 text-body text-amber-dim">{children}</div>
)

const TabEmptyState: React.FC<{
  tab: MovementTab
  origin: MovementOrigin
  detectionLevel: number
  technologyCityId: string | null
}> = ({ tab, origin, detectionLevel, technologyCityId }) => {
  switch (tab) {
  case 'sortants':
    return (
      <EmptyState>
        <p className="m-0">Aucun déplacement en cours.</p>
        <AnyLink to={movementSendPath(origin)} className={primaryLinkClass}>Envoyer des troupes</AnyLink>
      </EmptyState>
    )
  case 'entrants':
    return detectionLevel < 1 ? (
      <EmptyState>
        <p className="m-0">
          {technologyCityId ? (
            <AnyLink
              to={`/city/${technologyCityId}/base/technology`}
              search={{ detail: formatDetail('technology', TechnologyCode.DETECTION) }}
              className={textLinkClass}
            >
              Recherchez la Détection
            </AnyLink>
          ) : 'Recherchez la Détection'}{' '}
          pour être prévenu des attaques entrantes.
        </p>
      </EmptyState>
    ) : (
      <EmptyState><p className="m-0">Aucune attaque détectée.</p></EmptyState>
    )
  case 'retours':
    return <EmptyState><p className="m-0">Aucune troupe sur le chemin du retour.</p></EmptyState>
  case 'convois':
    return (
      <EmptyState>
        <p className="m-0">Aucun convoi de bourse en route.</p>
        <AnyLink to="/exchange" className={textLinkClass}>Ouvrir la bourse</AnyLink>
      </EmptyState>
    )
  case 'terrain':
    return (
      <EmptyState>
        <p className="m-0">Aucune troupe sur le terrain. Des éclaireurs envoyés seuls explorer une case y restent 24 h et voient alentour ; « Halte » arrête un mouvement sur la dernière case atteinte.</p>
      </EmptyState>
    )
  case 'routes':
    return (
      <EmptyState>
        <p className="m-0">Aucune route. Une route envoie un transport tout seul, toutes les X heures ou quand un seuil est atteint.</p>
      </EmptyState>
    )
  case 'occupations':
    return (
      <EmptyState>
        <p className="m-0">Aucune occupation. Une attaque « Occuper » victorieuse sur une ville ou un avant-poste permanent y installe votre garnison, qui prélève un tribut.</p>
      </EmptyState>
    )
  }
}

/**
 * Movements page (slice 045): cap meter, four tabs of compact tables. The selected movement is a `detail=` param;
 * in the game shell the world draws it in the detail panel (slice 057), alone it shows on the right.
 */
export const MovementPage: React.FC<MovementPageProps> = ({ cityId, outpostId, search }) => {
  const origin = movementOriginOf({ cityId, outpostId })
  const navigate = usePathNavigate()
  const now = useNow()
  const directory = useLocationDirectory()
  const tab = search.tab ?? DEFAULT_MOVEMENT_TAB
  const sort = search.sort ?? DEFAULT_MOVEMENT_SORT

  const { data: movements = [] } = useListMovements({ refetchInterval: LIST_REFETCH_MS })
  const { data: routes = [] } = useListRoutes({ refetchInterval: LIST_REFETCH_MS })
  const { data: incoming = [] } = useListIncomingMovements({ refetchInterval: LIST_REFETCH_MS })
  const { data: capacity } = useMovementCapacity()
  const { data: posts = [] } = usePosts()
  const { data: occupations = [] } = useOccupations()
  const { data: technologyList } = useListTechnologies()
  const detectionLevel = technologyList?.technologies.find(technology => technology.code === TechnologyCode.DETECTION)?.level ?? 0
  const incomingId = detailIdOf(search.detail, 'incoming') ?? search.incoming
  const movementId = detailIdOf(search.detail, 'movement') ?? undefined
  // Slice 061: `route:<id>`, `route:new` (`route:new:<kind>:<id>` from a dashboard) or `route:edit:<id>`.
  const routeDetail = detailIdOf(search.detail, 'route')
  const routeForm = routeDetail === 'new' || routeDetail?.startsWith('new:') || routeDetail?.startsWith('edit:')
  const editedRoute = routeDetail?.startsWith('edit:') ? routes.find(route => route.id === routeDetail.slice(5)) : undefined
  const selectedRoute = routeDetail && !routeForm ? routes.find(route => route.id === routeDetail) : undefined
  const routeNames = new Map(routes.map(route => [ route.id, route.name ]))
  const selectedIncoming = incomingId ? incoming.find(movement => movement.id === incomingId) : undefined
  const { data: movement } = useGetMovement(selectedIncoming ? null : movementId)

  useArrivalRefetch({
    arrivals: movements.filter(entry => !entry.battle_id),
    now,
    queryKey: troopKeys.movements,
  })
  useArrivalRefetch({ arrivals: incoming, now, queryKey: troopKeys.incomingMovements })

  const listPath = movementListPath(origin)
  const listSearch = (next: MovementListSearch & { detail?: string }) => ({
    tab: next.tab && next.tab !== DEFAULT_MOVEMENT_TAB ? next.tab : undefined,
    sort: next.sort && next.sort !== DEFAULT_MOVEMENT_SORT ? next.sort : undefined,
    detail: next.detail,
  })
  // Opening a movement adds a history entry (Back closes it); switching to another one replaces it.
  const select = (detail: string) => navigate({ to: listPath, search: listSearch({ tab, sort, detail }), replace: Boolean(search.detail) })

  const ownRows = (value: OwnMovementTab) => movementsOfTab(movements, value)
  const counts: Record<MovementTab, number> = {
    sortants: ownRows('sortants').length,
    entrants: incoming.length,
    retours: ownRows('retours').length,
    convois: ownRows('convois').length,
    terrain: posts.length,
    routes: routes.length,
    occupations: occupations.length,
  }
  const limitReached = Boolean(capacity && capacity.used >= capacity.limit)

  const openRoute = (detail: string) => navigate({ to: listPath, search: listSearch({ tab: 'routes', sort, detail }), replace: Boolean(search.detail) })
  const closeDetail = () => navigate({ to: listPath, search: listSearch({ tab, sort }) })

  const details = routeForm && (!routeDetail?.startsWith('edit:') || editedRoute)
    ? (
      <RouteForm
        key={routeDetail ?? 'new'}
        route={editedRoute}
        defaultOrigin={parseRouteEndpointKey(routeDetail?.startsWith('new:') ? routeDetail.slice(4) : undefined) ?? origin}
        onDone={id => openRoute(formatDetail('route', id))}
        onCancel={() => editedRoute ? openRoute(formatDetail('route', editedRoute.id)) : closeDetail()}
      />
    )
    : selectedRoute
      ? (
        <RouteDetails
          route={selectedRoute}
          onEdit={() => openRoute(formatDetail('route', `edit:${selectedRoute.id}`))}
          onDeleted={closeDetail}
        />
      )
      : selectedIncoming
        ? <IncomingMovementDetails movement={selectedIncoming} />
        : movement
          ? <MovementDetails movementId={movementId ?? ''} movement={movement} showMapButton />
          : movement === null
            // Arrived, halted or its battle over while it was open: the server no longer knows it.
            ? <LayoutDetailsEmpty>Ce mouvement est terminé.</LayoutDetailsEmpty>
            : <LayoutDetailsEmpty>Sélectionnez un mouvement pour voir son détail.</LayoutDetailsEmpty>
  const detailTitle = routeForm ? (editedRoute ? 'Modifier la route' : 'Nouvelle route') : selectedRoute ? 'Route' : 'Mouvement'

  const tabRows = tab === 'entrants' ? incoming : tab === 'routes' ? routes : tab === 'terrain' ? posts : tab === 'occupations' ? occupations : ownRows(tab)

  return (
    <LayoutPage details={details} detail={{ title: detailTitle, open: Boolean(search.detail) && (routeForm || Boolean(selectedRoute)) }}>
      <div className="space-y-3">
        <header className="flex flex-wrap items-end justify-between gap-3">
          <div className="space-y-1">
            <h1 className="m-0 text-title text-amber">Mouvements</h1>
            {limitReached && (
              <p className="m-0 text-meta text-danger" role="status">
                Limite atteinte : attendez un retour ou améliorez un centre de commandement.
              </p>
            )}
          </div>
          <div className="flex items-end gap-4">
            {capacity && <MovementCapacityReadout used={capacity.used} limit={capacity.limit} posts={capacity.posts} />}
            {tab === 'routes' ? (
              <button type="button" className={primaryLinkClass} onClick={() => openRoute(formatDetail('route', 'new'))}>Nouvelle route</button>
            ) : (
              <AnyLink to={movementSendPath(origin)} className={primaryLinkClass}>Envoyer des troupes</AnyLink>
            )}
          </div>
        </header>

        <MovementTabs
          tab={tab}
          counts={counts}
          onSelect={next => navigate({ to: listPath, search: listSearch({ ...search, tab: next }), replace: true })}
        />

        <div id={movementTabPanelId} role="tabpanel" aria-labelledby={movementTabId(tab)}>
          {tabRows.length === 0 ? (
            <TabEmptyState
              tab={tab}
              origin={origin}
              detectionLevel={detectionLevel}
              technologyCityId={cityId ?? directory.cities[0]?.id ?? null}
            />
          ) : tab === 'routes' ? (
            <RouteTable
              routes={routes}
              now={now}
              selectedId={selectedRoute?.id}
              onSelect={id => openRoute(formatDetail('route', id))}
              onEdit={id => openRoute(formatDetail('route', `edit:${id}`))}
            />
          ) : tab === 'terrain' ? (
            <PostList posts={posts} now={now} />
          ) : tab === 'occupations' ? (
            <OccupationList occupations={occupations} />
          ) : tab === 'entrants' ? (
            <IncomingMovementTable
              movements={incoming}
              sort={sort}
              onSort={next => navigate({ to: listPath, search: listSearch({ ...search, sort: next }), replace: true })}
              now={now}
              selectedId={selectedIncoming?.id}
              onSelect={id => select(formatDetail('incoming', id))}
            />
          ) : (
            <MovementTable
              tab={tab}
              movements={ownRows(tab)}
              sort={sort}
              onSort={next => navigate({ to: listPath, search: listSearch({ ...search, sort: next }), replace: true })}
              now={now}
              directory={directory}
              routeNames={routeNames}
              selectedId={selectedIncoming ? undefined : movementId}
              onSelect={id => select(formatDetail('movement', id))}
            />
          )}
        </div>
      </div>
    </LayoutPage>
  )
}
