import React, { useState } from 'react'
import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import axe from 'axe-core'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { BuildingCode, CombatStrategy, MovementAction, ReportType, TroopCode, type ObjectiveView } from '@eoneom/api-client'

/**
 * Accessibility smoke test: axe-core on the main shell components rendered in jsdom (HUD, dock, a catalogue grid,
 * a queue panel, a send wizard step, report list and report view). `color-contrast` is off: jsdom has no layout or
 * computed colours; contrast is covered by `palette-contrast.test.ts` and `a11y-guard.test.ts`. `region` is off too:
 * a component rendered alone sits outside the shell's landmarks.
 */

const NOW = Date.UTC(2026, 10, 28, 11, 4)

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, to, className, title, ...rest }: { children: React.ReactNode, to: string, className?: string, title?: string, [key: string]: unknown }) => (
    <a
      href={to}
      className={className}
      title={title}
      aria-current={rest['aria-current'] as 'page' | undefined}
      aria-label={rest['aria-label'] as string | undefined}
      aria-describedby={rest['aria-describedby'] as string | undefined}
    >
      {children}
    </a>
  ),
  useNavigate: () => vi.fn(),
  useRouterState: ({ select }: { select: (state: { location: { pathname: string, search: Record<string, unknown> } }) => unknown }) => select({ location: { pathname: '/city/c1/base/building', search: {} } }),
}))
vi.mock('#location/context', () => {
  const location = { cityId: 'c1', outpostId: null, setCity: vi.fn(), setOutpost: vi.fn() }
  return { useLocation: () => location, useOptionalLocation: () => location }
})
vi.mock('#location/activity-hooks', () => ({ useLocationActivity: () => ({ data: { movements: { count: 2, next_arrive_at: null } } }) }))
vi.mock('#city/hooks', () => ({
  useGetCity: () => ({
    data: {
      id: 'c1',
      name: 'Rouille-Mère',
      coordinates: { x: 98, y: 89 },
      plastic: 5000,
      mushroom: 4990,
      plasma: 10,
      water: 0,
      earnings_per_second: { plastic: 1, mushroom: 2, plasma: 0, water: 0 },
      warehouses_capacity: { plastic: 5000, mushroom: 5000 },
      energy: 106,
      energy_consumption: 40,
    },
    dataUpdatedAt: NOW,
  }),
  useListCities: () => ({ data: { cities: [ { id: 'c1', name: 'Rouille-Mère', coordinates: { x: 98, y: 89 } } ], count_limit: 3 } }),
}))
vi.mock('#outpost/hooks', () => ({
  useGetOutpost: () => ({ data: undefined, dataUpdatedAt: 0 }),
  useListOutposts: () => ({ data: { outposts: [], count_limit: 2 } }),
}))
vi.mock('#troop/hooks', () => ({ useListIncomingMovements: () => ({ data: [ { id: 'i1', arrive_at: NOW + 60_000, world_event_id: null, target: { id: 'c1' } } ] }) }))
vi.mock('#movement/post/hooks', () => ({ usePosts: () => ({ data: [] }) }))
vi.mock('#troop/upkeep/hooks', () => ({ useUpkeep: () => ({ data: { status: 'shortage', reserves_hours: null } }) }))
vi.mock('#movement/post/navigation', () => ({ useStartAdvance: () => () => undefined }))
vi.mock('#occupation/hooks', () => ({ useOccupations: () => ({ data: [] }) }))
vi.mock('#world-event/hooks', async importOriginal => ({
  ...await importOriginal<typeof import('#world-event/hooks')>(),
  useWorldEvents: () => ({ data: { current: [], recent: [] } }),
}))
vi.mock('#guild/hooks', () => ({ useGuildOverview: () => ({ data: { taken_jobs: 1, membership: { guild_code: 'builders', boost_multiplier: 1.2 }, guilds: [ { code: 'builders', name: 'Bâtisseurs' } ] } }) }))
vi.mock('#ui/header/resources/panel', () => ({
  RESOURCE_PANEL_ID: 'resource-panel',
  HeaderResourcePanel: () => <div id="resource-panel">détail</div>,
}))
vi.mock('#auth/hooks', () => ({ useLogout: () => ({ mutate: vi.fn() }) }))
vi.mock('#communication/report/hooks', () => ({ useCountUnreadReports: () => ({ data: 3 }), useGetReport: () => ({ data: undefined }), useMarkReportUnread: () => ({ mutate: vi.fn(), isPending: false }) }))
vi.mock('#communication/mail/hooks', () => ({ useCountUnreadMail: () => ({ data: 1 }) }))
vi.mock('#communication/bug-report/hooks', () => ({ useSendBugReport: () => ({ mutate: vi.fn(), isPending: false, error: null }) }))
vi.mock('#admin/system-player-observability/hooks', () => ({ useObservabilitySession: () => ({ data: { is_admin: false } }) }))
vi.mock('#alliance/hooks', () => ({ useMyAlliance: () => ({ data: { viewer_player_id: 'me' } }) }))
vi.mock('#onboarding/hooks', () => ({
  useOnboarding: () => ({
    data: {
      player: { id: 'me', name: 'Rivet' },
      tutorial: { state: 'completed', closed_at: 1, closed_step: 6 },
      dock: [ 'city', 'buildings', 'technologies', 'objectives', 'events', 'reports', 'journal', 'guilds' ].map(entry => ({ entry, revealed_at: 1, seen: entry !== 'technologies' })),
    },
    isError: false,
  }),
  useMarkDockSeen: () => ({ mutate: vi.fn() }),
}))
vi.mock('#objective/hooks', () => ({
  useObjectiveOverview: () => ({ data: { claimable_count: 2 } }),
  useClaimObjective: () => ({ mutate: vi.fn(), isPending: false }),
  useSkipObjective: () => ({ mutate: vi.fn(), isPending: false }),
}))
vi.mock('#expedition/hooks', () => ({ useJournal: () => ({ data: { visible: true, unread_count: 0 } }) }))
vi.mock('#journal/appearance', () => ({ useJournalAppearance: vi.fn() }))

import { Hud } from '#ui/shell/hud'
import { Dock } from '#ui/shell/dock'
import { ResourcePanelProvider } from '#ui/header/resources/context'
import { CatalogueGrid, type CatalogueGroup } from '#ui/catalogue/grid'
import type { CatalogueCardData } from '#ui/catalogue/card'
import { QueuePanel } from '#ui/queue-panel'
import { SortableQueueList } from '#ui/sortable-queue-list'
import { CountdownProgress } from '#ui/countdown-progress'
import { MovementSendStepOrder } from '#movement/send/step-order'
import { ReportList } from '#communication/report/list'
import { ReportDetails } from '#communication/report/details'
import { BugReportForm } from '#communication/bug-report/form'
import { BugReportButton } from '#communication/bug-report/button'
import { MapCellMenu } from '#map/cell-menu'
import { MainPanel } from '#ui/shell/panel'
import { AuthLanding } from '#auth/landing'
import { GuideTab } from '#objective/guide-tab'
import type { Report, ReportItem } from '#types'

const violations = async (container: Element = document.body): Promise<string[]> => {
  const results = await axe.run(container, {
    rules: {
      'color-contrast': { enabled: false },
      region: { enabled: false },
    },
  })
  return results.violations.map(violation =>
    `${violation.id} (${violation.impact}): ${violation.help} — ${violation.nodes.map(node => node.target.join(' ')).join(', ')}`
  )
}

const card = (code: string, overrides: Partial<CatalogueCardData> = {}): CatalogueCardData => ({
  code,
  name: `Carte ${code}`,
  image: `/${code}.webp`,
  amount: { kind: 'level', value: 1 },
  state: { kind: 'available', catalogue: 'building' },
  cost: { target_label: '▸ niv. 2', plastic: 100, mushroom: 50, plasma: 0, duration: 120 },
  stock: { plastic: 50, mushroom: 500, plasma: 0, water: 0 },
  ...overrides,
})

const groups: CatalogueGroup[] = [
  {
    id: 'production',
    title: 'Production',
    cards: [
      card('a'),
      card('b', { state: { kind: 'missing_requirement', first: { name: 'Laboratoire de recherche', level: 3 }, more: 0 } }),
      card('c', { progress: { elapsed: 0.4 } }),
    ],
  },
  { id: 'storage', title: 'Stockage', cards: [ card('d') ] },
]

const GridHarness: React.FC = () => {
  const [ selected, setSelected ] = useState<string | null>('a')
  return <CatalogueGrid scope="building" groups={groups} selectedCode={selected} onSelect={setSelected} queue={<p>File de construction</p>} />
}

const zero = { plastic: 0, mushroom: 0, plasma: 0, water: 0 }

const battleReport = {
  id: 'r1',
  type: ReportType.BATTLE,
  recorded_at: NOW,
  origin: { x: 1, y: 1 },
  destination: { x: 4, y: 5 },
  was_read: true,
  troops: [ { code: TroopCode.EXPLORER, count: 2 } ],
  resources: { ...zero, plastic: 480 },
  battle: {
    perspective: 'attacker',
    winner: 'attacker',
    attacker_player_id: 'p1',
    defender_player_id: 'p2',
    attacker_strategy: CombatStrategy.BALANCED,
    defender_strategy: CombatStrategy.BALANCED,
    attacker_modifiers: [],
    defender_modifiers: [],
    casualties_defender: [],
    rounds_played: 1,
    round_summaries: [ { round: 1, attacker_attack_pool: 10, attacker_life_pool: 20, defender_attack_pool: 5, defender_life_pool: 0 } ],
    outcome: { occupied: false, loot_applied: true, destroyed_temp_outpost: false, attacker_retreated: false, regrown_defenses: [], relics: [] },
  },
} as unknown as Report

const reportItems = [
  { id: 'r1', type: ReportType.BATTLE, recorded_at: NOW, origin: { x: 1, y: 1 }, destination: { x: 4, y: 5 }, was_read: false, outcome: 'victory' },
  { id: 'r2', type: ReportType.SPY, recorded_at: NOW, origin: { x: 1, y: 1 }, destination: { x: 6, y: 2 }, was_read: true, outcome: 'failure' },
] as unknown as ReportItem[]

describe('accessibility (axe-core, WCAG 2.2 AA)', () => {
  beforeEach(() => {
    window.matchMedia = vi.fn().mockReturnValue({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }) as unknown as typeof window.matchMedia
  })

  it('HUD', async () => {
    const { container } = render(<ResourcePanelProvider><Hud /></ResourcePanelProvider>)
    expect(await violations(container)).toEqual([])
  })

  it('dock', async () => {
    const { container } = render(<Dock active="buildings" />)
    expect(await violations(container)).toEqual([])
  })

  it('catalogue card grid', async () => {
    const { container } = render(<GridHarness />)
    expect(await violations(container)).toEqual([])
  })

  it('queue panel with a running job and reorderable waiting rows', async () => {
    const { container } = render(
      <QueuePanel
        title="Construction"
        depth="2/3"
        active={<CountdownProgress summary="Ferme niveau 2" elapsedProgress={0.3} remainingSeconds={90} />}
        queue={(
          <SortableQueueList
            items={[ { id: 'a', name: 'Ferme niveau 3' }, { id: 'b', name: 'Usine niveau 4' } ]}
            getId={row => row.id}
            getLabel={row => row.name}
            onReorder={vi.fn()}
            renderContent={row => <span>{row.name}</span>}
            renderActions={row => <button type="button" aria-label={`Annuler ${row.name}`}>×</button>}
          />
        )}
      />
    )
    expect(await violations(container)).toEqual([])
  })

  it('send wizard, order step', async () => {
    const { container } = render(
      <MovementSendStepOrder
        kind="enemy_city"
        choices={[
          { action: MovementAction.ATTACK, label: 'Attaquer' },
          { action: MovementAction.SPY, label: 'Espionner', disabled_reason: 'Recherchez Espionnage' },
        ] as never}
        action={MovementAction.ATTACK}
        onAction={vi.fn()}
        troops={[ { code: TroopCode.EXPLORER, count: 4 }, { code: TroopCode.SETTLER, count: 1 } ]}
        selection={{ [TroopCode.EXPLORER]: 2 }}
        onSelectionChange={vi.fn()}
        notice={null}
        cargo={{ ...zero }}
        cargoMax={{ ...zero }}
        showWater
        transportCapacity={0}
        cargoLoad={0}
        onCargoChange={vi.fn()}
        strategy={CombatStrategy.BALANCED}
        onStrategyChange={vi.fn()}
        blockers={[]}
      />
    )
    expect(await violations(container)).toEqual([])
  })

  it('report list and battle report', async () => {
    const { container } = render(
      <>
        <ReportList
          reports={reportItems}
          currentPage={1}
          total={2}
          pageSize={20}
          wasReadFilter={undefined}
          unreadCount={1}
          markAllPending={false}
          onPageChange={vi.fn()}
          onFilterChange={vi.fn()}
          onReportSelect={vi.fn()}
          onMarkAllAsRead={vi.fn()}
        />
        <ReportDetails report={battleReport} />
      </>
    )
    expect(await violations(container)).toEqual([])
  })

  it('cell menu', async () => {
    render(
      <div className="relative">
        <MapCellMenu
          coordinates={{ x: 4, y: 5 }}
          anchor={{ x: 10, y: 10, size: 32 }}
          stage={{ width: 800, height: 600 }}
          title="Case (4, 5)"
          actions={[ { key: 'attack', label: 'Attaquer' }, { key: 'spy', label: 'Espionner', disabledReason: 'Recherchez Espionnage' } ]}
          onAction={vi.fn()}
          onDetails={vi.fn()}
          onClose={vi.fn()}
        />
      </div>
    )
    expect(await violations()).toEqual([])
  })

  it('Guide step card with targets (slice 078)', async () => {
    const step = {
      id: 'o1', kind: 'guide', code: 'guide_storage', status: 'active', progress: { current: 1, target: 2 },
      reward: { plastic: 400, mushroom: 400 }, skippable_at: null, expires_at: null, position: { index: 4, total: 26 },
      chain_code: null, assigned_at: 0, completed_at: null, claimed_at: null, world_event_id: null, story: null,
      targets: [
        { kind: 'building', code: BuildingCode.PLASTIC_WAREHOUSE, level: 1, reached: true },
        { kind: 'building', code: BuildingCode.MUSHROOM_WAREHOUSE, level: 1, reached: false },
      ],
    } satisfies ObjectiveView
    const { container } = render(<GuideTab guide={{ current: step, done: 3, total: 26, finished: false, closed: [] }} cityId="c1" />)
    expect(screen.getByRole('list', { name: 'À atteindre' })).toBeInTheDocument()
    expect(await violations(container)).toEqual([])
  })

  it('landing page, with the landmark rule on (slice 069)', async () => {
    // A whole page with its own header, main and footer: every piece of content must sit in a landmark.
    const { container } = render(<AuthLanding onSignup={vi.fn()} onLogin={vi.fn()} />)
    const results = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } })
    expect(results.violations.map(violation => `${violation.id}: ${violation.nodes.map(node => node.target.join(' ')).join(', ')}`)).toEqual([])
  })

  it('bug report dialog', async () => {
    render(<BugReportForm onClose={vi.fn()} />)
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Voir' }))
    expect(await violations()).toEqual([])
  })
})

const CellMenuHarness: React.FC<{ onClose?: () => void }> = ({ onClose }) => {
  const [ open, setOpen ] = useState(false)
  return (
    <div className="relative">
      <button type="button" onClick={() => setOpen(true)}>Ouvrir le menu</button>
      {open ? (
        <MapCellMenu
          coordinates={{ x: 4, y: 5 }}
          anchor={{ x: 10, y: 10, size: 32 }}
          stage={{ width: 800, height: 600 }}
          title="Case (4, 5)"
          actions={[
            { key: 'attack', label: 'Attaquer' },
            { key: 'spy', label: 'Espionner', disabledReason: 'Recherchez Espionnage' },
            { key: 'collect', label: 'Récupérer' },
          ]}
          onAction={vi.fn()}
          onDetails={vi.fn()}
          onClose={() => {
            onClose?.()
            setOpen(false)
          }}
        />
      ) : null}
    </div>
  )
}

const PanelHarness: React.FC = () => {
  const [ open, setOpen ] = useState(false)
  return (
    <>
      <nav className="dock"><button type="button" onClick={() => setOpen(true)}>Bâtiments</button></nav>
      {open ? (
        <MainPanel screen={{ key: 'buildings', title: 'Bâtiments' } as never} wide={false} onToggleWide={vi.fn()} onClose={() => setOpen(false)}>
          <p>Contenu</p>
        </MainPanel>
      ) : null}
    </>
  )
}

describe('keyboard (accessibility pass)', () => {
  it('a screen opened from the dock takes the focus, and closing it gives it back to the dock entry', async () => {
    const user = userEvent.setup()
    render(<PanelHarness />)
    const entry = screen.getByRole('button', { name: 'Bâtiments' })
    entry.focus()
    await user.keyboard('{Enter}')
    const panel = screen.getByRole('region', { name: 'Bâtiments' })
    expect(panel.querySelector('#main-panel-title')).toHaveFocus()
    await user.click(within(panel).getByRole('button', { name: 'Fermer le panneau' }))
    expect(screen.queryByRole('region')).not.toBeInTheDocument()
    expect(entry).toHaveFocus()
  })

  it('bug report dialog: focus starts in the field, Tab stays inside, Escape closes and focus returns to the HUD button', async () => {
    const user = userEvent.setup()
    render(<BugReportButton />)
    const opener = screen.getByRole('button', { name: 'Signaler un bug' })
    await user.click(opener)
    const dialog = screen.getByRole('dialog', { name: 'Signaler un bug' })
    expect(within(dialog).getByRole('textbox')).toHaveFocus()

    const close = within(dialog).getByRole('button', { name: 'Fermer' })
    close.focus()
    await user.tab({ shift: true })
    // Shift+Tab from the first control wraps to the last enabled one (« Annuler »; « Envoyer » is disabled while empty).
    expect(within(dialog).getByRole('button', { name: 'Annuler' })).toHaveFocus()
    await user.tab()
    expect(close).toHaveFocus()

    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(opener).toHaveFocus()
  })

  it('cell menu: ↑/↓ move between enabled items, Escape closes and focus goes back to the opener', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    render(<CellMenuHarness onClose={onClose} />)
    const opener = screen.getByRole('button', { name: 'Ouvrir le menu' })
    await user.click(opener)
    const items = screen.getAllByRole('menuitem')
    expect(items[0]).toHaveFocus()
    await user.keyboard('{ArrowDown}')
    // « Espionner » is disabled: skipped.
    expect(screen.getByRole('menuitem', { name: /Récupérer/ })).toHaveFocus()
    await user.keyboard('{ArrowDown}')
    expect(screen.getByRole('menuitem', { name: 'Détails' })).toHaveFocus()
    await user.keyboard('{ArrowDown}')
    expect(items[0]).toHaveFocus()
    await user.keyboard('{End}')
    expect(screen.getByRole('menuitem', { name: 'Détails' })).toHaveFocus()

    await user.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalled()
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(opener).toHaveFocus()
  })

  it('report rows are buttons and say « non lu » in words', async () => {
    const user = userEvent.setup()
    const onReportSelect = vi.fn()
    render(
      <ReportList
        reports={reportItems}
        currentPage={1}
        total={2}
        pageSize={20}
        wasReadFilter={undefined}
        unreadCount={1}
        markAllPending={false}
        onPageChange={vi.fn()}
        onFilterChange={vi.fn()}
        onReportSelect={onReportSelect}
        onMarkAllAsRead={vi.fn()}
      />
    )
    const unread = screen.getByRole('button', { name: /Bataille.*non lu/ })
    expect(screen.getByRole('button', { name: /Espionnage/ })).not.toHaveTextContent('non lu')
    unread.focus()
    await user.keyboard('{Enter}')
    expect(onReportSelect).toHaveBeenCalledWith('r1')
  })

  it('a full store shows a warning shape, not only red', () => {
    render(<ResourcePanelProvider><Hud /></ResourcePanelProvider>)
    const plastic = document.querySelector('[data-resource="Plastique"]') as HTMLElement
    expect(plastic).toHaveAttribute('data-full', 'true')
    expect(plastic.querySelector('[data-full-mark]')).not.toBeNull()
    // Plasma has no warehouse cap: never full, no mark.
    const plasma = document.querySelector('[data-resource="Plasma"]') as HTMLElement
    expect(plasma).not.toHaveAttribute('data-full')
    expect(plasma.querySelector('[data-full-mark]')).toBeNull()
  })
})
