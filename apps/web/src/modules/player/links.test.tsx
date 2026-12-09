import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import {
  AllianceRole,
  FactionCode,
  OutpostType,
  ReportType,
  type AllianceGetDataResponse,
  type WorldTarget,
} from '@eoneom/api-client'

import type { Report } from '#types'

let allianceDetails: AllianceGetDataResponse | undefined

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, to, params, search, className, style }: {
    children: React.ReactNode
    to: string
    params?: Record<string, string>
    search?: Record<string, string>
    className?: string
    style?: React.CSSProperties
  }) => {
    const path = Object.entries(params ?? {}).reduce((href, [ key, value ]) => href.replace(`$${key}`, value), to)
    const query = search ? `?${new URLSearchParams(search).toString()}` : ''
    return <a href={`${path}${query}`} className={className} style={style}>{children}</a>
  },
  useNavigate: () => vi.fn(),
  useRouterState: () => '/inbox/report',
}))
vi.mock('#communication/report/context', async importOriginal => ({
  ...await importOriginal<typeof import('#communication/report/context')>(),
  useReportContext: () => ({ directory: { cities: [], outposts: [], allied_cities: [] }, viewerId: 'me', origin: null, now: 0 }),
}))
vi.mock('#communication/report/hooks', () => ({ useMarkReportUnread: () => ({ mutate: vi.fn(), isPending: false }) }))
vi.mock('#communication/mail/hooks', () => ({
  useDeleteMail: () => ({ mutate: vi.fn(), isPending: false }),
  useMarkMailUnread: () => ({ mutate: vi.fn(), isPending: false }),
}))
vi.mock('#communication/abuse-report/hooks', () => ({
  promptAbuseReason: vi.fn(),
  useReportAbuse: () => ({ mutate: vi.fn(), isPending: false }),
}))
vi.mock('#communication/block/hooks', () => ({
  useListBlockedPlayers: () => ({ data: [ { id: 'b1', name: 'Bruno', blocked_at: 0 } ], isPending: false }),
  useUnblockPlayer: () => ({ mutate: vi.fn(), isPending: false }),
}))
vi.mock('#alliance/hooks', () => ({
  useAllianceDetails: () => ({ data: allianceDetails, isPending: false, error: null }),
  useAllianceAction: () => ({ mutate: vi.fn(), isPending: false }),
  useAllianceApplications: () => ({ data: [] }),
}))
vi.mock('#location/context', () => ({
  useLocation: () => ({ cityId: null, outpostId: null }),
  useOptionalLocation: () => null,
}))
vi.mock('#city/hooks', () => ({ useListCities: () => ({ data: { cities: [] } }) }))
vi.mock('#route/hooks', () => ({ useSetRouteRefusals: () => ({ mutate: vi.fn(), isPending: false }) }))

import { PlayerLink } from '#player/link'
import { MailDetails } from '#communication/mail/details'
import { BlockedPlayers } from '#communication/block/list'
import { AlliancePublicView } from '#alliance/public-view'
import { MyAlliance } from '#alliance/my-alliance'
import { ReportDetails } from '#communication/report/details'
import { MapDrawerTargets } from '#map/drawer/targets'
import { MapDrawerCell } from '#map/drawer/cell'

afterEach(cleanup)

const href = (name: string) => screen.getByRole('link', { name }).getAttribute('href')

const report = (overrides: Partial<Report>): Report => ({
  id: 'r1',
  type: ReportType.BATTLE,
  recorded_at: 0,
  origin: { x: 1, y: 1 },
  destination: { x: 4, y: 5 },
  was_read: true,
  troops: [],
  resources: { plastic: 0, mushroom: 0, plasma: 0, water: 0 },
  remaining_resources: { plastic: 0, mushroom: 0, plasma: 0, water: 0 },
  ...overrides,
})

describe('links to profiles (slice 054)', () => {
  it('PlayerLink writes `[TAG] Name` in the faction colour', () => {
    render(<PlayerLink id="p1" name="Rivet" alliance_tag="ABC" faction_code={FactionCode.THE_CONFEDERATION} />)
    const link = screen.getByRole('link', { name: '[ABC] Rivet' })
    expect(link).toHaveAttribute('href', '/player/p1')
    expect(link).toHaveStyle({ color: '#5dade2' })
  })

  it('links the sender and recipient of a letter', () => {
    render(
      <MailDetails
        mail={{
          id: 'm1',
          subject: 'Salut',
          body: 'Corps',
          sender: { id: 's1', name: 'Alice', faction_code: FactionCode.THE_CONFEDERATION },
          from_game: false,
          recipient: { id: 'r1', name: 'Bob', faction_code: FactionCode.THE_CONFEDERATION },
          sent_at: 0,
          was_read: true,
          in_reply_to: null,
        }}
        box="inbox"
        onReply={vi.fn()}
        onDeleted={vi.fn()}
      />
    )
    expect(href('Alice')).toBe('/player/s1')
    expect(href('Bob')).toBe('/player/r1')
  })

  it('shows a letter from the game without sender link, reply or report (slice 063)', () => {
    render(
      <MailDetails
        mail={{
          id: 'm2',
          subject: 'Votre rapport de bug : Corrigé',
          body: 'Corps',
          sender: null,
          from_game: true,
          recipient: { id: 'r1', name: 'Bob', faction_code: FactionCode.THE_CONFEDERATION },
          sent_at: 0,
          was_read: true,
          in_reply_to: null,
        }}
        box="inbox"
        onReply={vi.fn()}
        onDeleted={vi.fn()}
      />
    )
    expect(screen.getByText('L\'équipe d\'Eoneom')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Répondre' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Signaler' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Supprimer' })).toBeInTheDocument()
  })

  it('links blocked players', () => {
    render(<BlockedPlayers onClose={vi.fn()} />)
    expect(href('Bruno')).toBe('/player/b1')
  })

  it('links the chef and lists the members of a public alliance', () => {
    allianceDetails = {
      id: 'a1',
      name: 'Les Rouilleurs',
      tag: 'ABC',
      description: '',
      faction_code: FactionCode.THE_CONFEDERATION,
      created_at: 0,
      member_count: 2,
      chef: { id: 'c1', name: 'Rivet' },
      members: [
        { player_id: 'c1', name: 'Rivet', role: AllianceRole.CHEF },
        { player_id: 'm2', name: 'Morn', role: AllianceRole.MEMBRE },
      ],
    }
    render(<AlliancePublicView allianceId="a1" />)
    expect(screen.getAllByRole('link', { name: 'Rivet' }).map(link => link.getAttribute('href'))).toEqual([ '/player/c1', '/player/c1' ])
    expect(href('Morn')).toBe('/player/m2')
    expect(screen.getByText('Membre')).toBeInTheDocument()
  })

  it('links own alliance members', () => {
    render(
      <MyAlliance
        viewerId="c1"
        alliance={{
          id: 'a1',
          name: 'Les Rouilleurs',
          tag: 'ABC',
          description: '',
          faction_code: FactionCode.THE_CONFEDERATION,
          created_at: 0,
          viewer_role: AllianceRole.CHEF,
          members: [
            { player_id: 'c1', name: 'Rivet', role: AllianceRole.CHEF, joined_at: 0, cities: [] },
            { player_id: 'm2', name: 'Morn', role: AllianceRole.MEMBRE, joined_at: 0, cities: [] },
          ],
        }}
      />
    )
    expect(href('Morn')).toBe('/player/m2')
  })

  it('links both sides of a battle report and the owner of stationed troops', () => {
    const { unmount } = render(
      <ReportDetails
        report={report({
          battle_players: { attacker_name: '[ABC] Alice', defender_name: 'Bob' },
          battle: {
            battle_id: 'b1',
            movement_id: 'mv1',
            perspective: 'reinforcement',
            attacker_player_id: 'pa',
            defender_player_id: 'pd',
            attacker_faction_code: FactionCode.THE_CONFEDERATION,
            defender_faction_code: FactionCode.THE_ASH_LITURGY,
            target_kind: 'city',
            winner: 'attacker',
            attacker_strategy: 'balanced',
            defender_strategy: 'balanced',
            rounds_played: 1,
            outcome: { occupied: true, destroyed_temp_outpost: false, loot_applied: false, attacker_retreated: false },
            casualties_attacker: [],
            casualties_defender: [],
            round_summaries: [],
            sheltered: { plastic: 0, mushroom: 0, plasma: 0, water: 0 },
          } as unknown as Report['battle'],
        })}
      />
    )
    expect(href('[ABC] Alice')).toBe('/player/pa')
    expect(href('Bob')).toBe('/player/pd')
    unmount()

    render(<ReportDetails report={report({ type: ReportType.REINFORCEMENT, reinforcement: { owner_player_id: 'o1', owner_name: '[ABC] Ally' } })} />)
    expect(href('[ABC] Ally')).toBe('/player/o1')
  })

  it('links the spy owner of a spy-detected report', () => {
    render(
      <ReportDetails
        report={report({
          type: ReportType.SPY_DETECTED,
          spy_detected: {
            spy_owner: { id: 'spy', name: 'Espion', faction_code: FactionCode.THE_CONFEDERATION },
            target: { kind: 'city', name: 'Bastion', coordinates: { x: 4, y: 5 } } as never,
            scouts_destroyed: 2,
          },
        })}
      />
    )
    expect(screen.getAllByRole('link', { name: 'Espion' }).map(link => link.getAttribute('href'))).toEqual([ '/player/spy', '/player/spy' ])
  })

  it('links settlement owners in the map drawer and the targets list', () => {
    const target: WorldTarget = {
      kind: 'outpost',
      id: 'o1',
      category: 'target',
      relation: 'system',
      name: null,
      outpost_type: OutpostType.PERMANENT,
      owner_player_id: 'sys',
      owner_name: 'Harrow',
      alliance_tag: null,
      faction_code: FactionCode.THE_ASH_LITURGY,
      size: null,
      coordinates: { x: 3, y: 3 },
      nearest: { kind: 'city', id: 'c1', coordinates: { x: 1, y: 1 }, distance: 4 },
      intel: null,
      seen_at: null,
    }
    const { unmount } = render(
      <MapDrawerTargets
        targets={[ target ]}
        loading={false}
        radius={15}
        attack={0}
        now={0}
        espionageLevel={0}
        onView={vi.fn()}
        onSpy={vi.fn()}
        onAttack={vi.fn()}
      />
    )
    expect(href('Harrow')).toBe('/player/sys')
    unmount()

    render(
      <MapDrawerCell
        coordinates={{ x: 2, y: 2 }}
        terrain={undefined}
        explored={undefined}
        metric={null}
        city={{
          id: 'c2',
          name: 'Rouille',
          player_id: 'p7',
          owner_name: 'Rivet',
          faction_code: FactionCode.THE_CONFEDERATION,
          alliance_tag: 'ABC',
          relation: 'enemy',
          size: 1,
          coordinates: { x: 2, y: 2 },
          seen_at: null,
          stale: false,
        }}
        outpost={null}
        intel={null}
        attack={0}
        now={0}
        actions={[]}
        onAction={vi.fn()}
      />
    )
    expect(href('[ABC] Rivet')).toBe('/player/p7')
  })
})
