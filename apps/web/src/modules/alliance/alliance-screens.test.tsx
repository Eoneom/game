import React from 'react'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AllianceError, AllianceRole, RankingCategory, RankingKind } from '@eoneom/api-client'

import { client } from '#helpers/api'
import { radioError, radioInfo } from '#ui/radio/store'
import { createQueryWrapper, nok, ok } from '../../test-utils/query'
import { NoAlliance } from './no-alliance'
import { MyAlliance } from './my-alliance'

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, className }: { children: React.ReactNode, className?: string }) => <a href="#" className={className}>{children}</a>,
}))
vi.mock('#auth/context', () => ({ useAuth: () => ({ token: 'tok' }) }))
vi.mock('#ui/radio/store', async importOriginal => ({
  ...await importOriginal<typeof import('#ui/radio/store')>(),
  radioError: vi.fn(),
  radioInfo: vi.fn(),
}))

const renderWithQuery = (ui: React.ReactElement) => {
  const { wrapper: Wrapper } = createQueryWrapper()
  return render(<Wrapper>{ui}</Wrapper>)
}

const allianceRef = (id: string, name: string, tag: string) => ({ id, name, tag })

const member = (player_id: string, name: string, role: AllianceRole) => ({
  player_id,
  name,
  role,
  cities: [ { id: `${player_id}-c`, name: `Ville de ${name}`, coordinates: { x: 10, y: 20 } } ],
})

const myAlliance = (viewer_role: AllianceRole, members = [
  member('me', 'Moi', viewer_role),
  member('p2', 'Officière', AllianceRole.OFFICIER),
  member('p3', 'Recrue', AllianceRole.MEMBRE),
]) => ({
  id: 'a1',
  name: 'Les Rouilles',
  tag: 'RUST',
  description: 'Nous tenons le delta.',
  created_at: Date.now() - 86_400_000,
  viewer_role,
  members,
}) as never

describe('alliance screens', () => {
  beforeEach(() => {
    vi.mocked(radioError).mockClear()
    vi.mocked(radioInfo).mockClear()
    vi.spyOn(client.alliance, 'search').mockResolvedValue(ok({ alliances: [] }) as never)
    vi.spyOn(client.alliance, 'listInvitations').mockResolvedValue(ok({ invitations: [] }) as never)
    vi.spyOn(client.alliance, 'listApplications').mockResolvedValue(ok({ received: [], sent: [] }) as never)
    vi.spyOn(client.ranking, 'me').mockResolvedValue(ok({ positions: [] }) as never)
  })
  afterEach(() => vi.restoreAllMocks())

  describe('without an alliance', () => {
    it('founds an alliance with the trimmed name and an upper-case tag', async () => {
      const create = vi.spyOn(client.alliance, 'create').mockResolvedValue(ok() as never)
      const user = userEvent.setup()
      renderWithQuery(<NoAlliance cooldownUntil={null} />)

      const found = screen.getByRole('button', { name: 'Fonder' })
      expect(found).toBeDisabled()
      await user.type(screen.getByLabelText('Nom de l\'alliance'), '  Les Rouilles  ')
      expect(found).toBeDisabled()
      await user.type(screen.getByLabelText('Tag'), 'rust')
      await user.type(screen.getByLabelText('Description'), 'Le delta.')
      await user.click(found)

      await waitFor(() => expect(create).toHaveBeenCalledWith('tok', { name: 'Les Rouilles', tag: 'RUST', description: 'Le delta.' }))
      expect(radioInfo).toHaveBeenCalledWith('Alliance fondée')
    })

    it('shows the refusal when the tag is taken', async () => {
      vi.spyOn(client.alliance, 'create').mockResolvedValue(nok(AllianceError.TAG_TAKEN) as never)
      const user = userEvent.setup()
      renderWithQuery(<NoAlliance cooldownUntil={null} />)

      await user.type(screen.getByLabelText('Nom de l\'alliance'), 'Les Rouilles')
      await user.type(screen.getByLabelText('Tag'), 'RUST')
      await user.click(screen.getByRole('button', { name: 'Fonder' }))

      await waitFor(() => expect(radioError).toHaveBeenCalledWith('Ce tag est déjà pris'))
    })

    it('announces the leave cooldown', () => {
      renderWithQuery(<NoAlliance cooldownUntil={Date.now() + 3_600_000} />)

      expect(screen.getByRole('status')).toHaveTextContent('Vous avez quitté une alliance : vous pourrez en rejoindre ou en fonder une')
    })

    it('says when no alliance matches the search', async () => {
      renderWithQuery(<NoAlliance cooldownUntil={null} />)

      expect(await screen.findByText('Aucune alliance trouvée.')).toBeInTheDocument()
    })

    it('applies to a found alliance with the message, and marks alliances already applied to', async () => {
      vi.mocked(client.alliance.search).mockResolvedValue(ok({
        alliances: [
          { ...allianceRef('a1', 'Les Rouilles', 'RUST'), member_count: 1 },
          { ...allianceRef('a2', 'Delta', 'DLT'), member_count: 4 },
        ],
      }) as never)
      vi.mocked(client.alliance.listApplications).mockResolvedValue(ok({
        received: [],
        sent: [ { id: 'ap1', alliance: allianceRef('a2', 'Delta', 'DLT'), created_at: Date.now() } ],
      }) as never)
      const apply = vi.spyOn(client.alliance, 'apply').mockResolvedValue(ok() as never)
      const withdraw = vi.spyOn(client.alliance, 'withdrawApplication').mockResolvedValue(ok() as never)
      const user = userEvent.setup()
      renderWithQuery(<NoAlliance cooldownUntil={null} />)

      const rouilles = (await screen.findByText('[RUST] Les Rouilles')).closest('li') as HTMLElement
      expect(within(rouilles).getByText('1 membre')).toBeInTheDocument()
      const search = screen.getByText('[DLT] Delta', { selector: 'section:last-of-type a' }).closest('li') as HTMLElement
      expect(within(search).getByText('4 membres')).toBeInTheDocument()
      expect(within(search).getByText('Candidature envoyée')).toBeInTheDocument()

      await user.type(screen.getByLabelText('Message de candidature'), 'Je tiens une ville au nord.')
      await user.click(within(rouilles).getByRole('button', { name: 'Postuler' }))
      await waitFor(() => expect(apply).toHaveBeenCalledWith('tok', { alliance_id: 'a1', message: 'Je tiens une ville au nord.' }))
      await waitFor(() => expect(screen.getByLabelText('Message de candidature')).toHaveValue(''))

      await user.click(screen.getByRole('button', { name: 'Retirer' }))
      await waitFor(() => expect(withdraw).toHaveBeenCalledWith('tok', { application_id: 'ap1' }))
      expect(radioInfo).toHaveBeenCalledWith('Candidature retirée')
    })

    it('applies without a message when none is written', async () => {
      vi.mocked(client.alliance.search).mockResolvedValue(ok({ alliances: [ { ...allianceRef('a1', 'Les Rouilles', 'RUST'), member_count: 2 } ] }) as never)
      const apply = vi.spyOn(client.alliance, 'apply').mockResolvedValue(ok() as never)
      const user = userEvent.setup()
      renderWithQuery(<NoAlliance cooldownUntil={null} />)

      await user.type(screen.getByLabelText('Message de candidature'), '   ')
      await user.click(await screen.findByRole('button', { name: 'Postuler' }))

      await waitFor(() => expect(apply).toHaveBeenCalledWith('tok', { alliance_id: 'a1' }))
    })

    it('accepts or refuses a received invitation', async () => {
      vi.mocked(client.alliance.listInvitations).mockResolvedValue(ok({
        invitations: [
          { id: 'i1', alliance: allianceRef('a1', 'Les Rouilles', 'RUST'), invited_by: { id: 'p9', name: 'Recruteur' }, expires_at: Date.now() + 3_600_000 },
          { id: 'i2', alliance: allianceRef('a2', 'Delta', 'DLT'), invited_by: { id: 'p8', name: 'Émissaire' }, expires_at: Date.now() + 3_600_000 },
        ],
      }) as never)
      const accept = vi.spyOn(client.alliance, 'acceptInvitation').mockResolvedValue(ok() as never)
      const refuse = vi.spyOn(client.alliance, 'refuseInvitation').mockResolvedValue(ok() as never)
      const user = userEvent.setup()
      renderWithQuery(<NoAlliance cooldownUntil={null} />)

      expect(await screen.findByText(/Invité par Recruteur/)).toBeInTheDocument()
      const [ first, second ] = screen.getByRole('heading', { name: 'Invitations reçues' }).parentElement!.querySelectorAll('li')
      await user.click(within(first as HTMLElement).getByRole('button', { name: 'Accepter' }))
      await user.click(within(second as HTMLElement).getByRole('button', { name: 'Refuser' }))

      await waitFor(() => expect(accept).toHaveBeenCalledWith('tok', { invitation_id: 'i1' }))
      await waitFor(() => expect(refuse).toHaveBeenCalledWith('tok', { invitation_id: 'i2' }))
      expect(radioInfo).toHaveBeenCalledWith('Invitation refusée')
    })
  })

  describe('in an alliance', () => {
    it('lets the chef promote, demote, hand over and kick, but not act on themself', async () => {
      const setRole = vi.spyOn(client.alliance, 'setRole').mockResolvedValue(ok() as never)
      const transfer = vi.spyOn(client.alliance, 'transferLeadership').mockResolvedValue(ok() as never)
      const kick = vi.spyOn(client.alliance, 'kick').mockResolvedValue(ok() as never)
      const user = userEvent.setup()
      renderWithQuery(<MyAlliance alliance={myAlliance(AllianceRole.CHEF)} viewerId="me" />)

      expect(screen.getByRole('heading', { name: '[RUST] Les Rouilles' })).toBeInTheDocument()
      expect(screen.getByText(/Votre rôle : Chef/)).toBeInTheDocument()
      const rows = screen.getByRole('heading', { name: 'Membres (3)' }).parentElement!.querySelectorAll(':scope > ul > li')
      const [ self, officer, recruit ] = Array.from(rows) as HTMLElement[]
      expect(within(self).queryByRole('button')).toBeNull()
      expect(within(officer).queryByRole('button', { name: 'Promouvoir' })).toBeNull()

      await user.click(within(recruit).getByRole('button', { name: 'Promouvoir' }))
      await waitFor(() => expect(setRole).toHaveBeenCalledWith('tok', { player_id: 'p3', role: AllianceRole.OFFICIER }))
      await user.click(within(officer).getByRole('button', { name: 'Rétrograder' }))
      await waitFor(() => expect(setRole).toHaveBeenCalledWith('tok', { player_id: 'p2', role: AllianceRole.MEMBRE }))

      await user.click(within(officer).getByRole('button', { name: 'Nommer chef' }))
      expect(within(officer).getByText('Officière dirige l\'alliance, vous devenez officier.')).toBeInTheDocument()
      await user.click(within(officer).getByRole('button', { name: 'Confirmer ?' }))
      await waitFor(() => expect(transfer).toHaveBeenCalledWith('tok', { player_id: 'p2' }))

      await user.click(within(recruit).getByRole('button', { name: 'Exclure' }))
      await user.click(within(recruit).getByRole('button', { name: 'Confirmer ?' }))
      await waitFor(() => expect(kick).toHaveBeenCalledWith('tok', { player_id: 'p3' }))
      expect(radioInfo).toHaveBeenCalledWith('Membre exclu')
    })

    it('lets an officer kick members only and leave the alliance', async () => {
      const leave = vi.spyOn(client.alliance, 'leave').mockResolvedValue(ok() as never)
      const user = userEvent.setup()
      const members = [
        member('chef', 'Cheffe', AllianceRole.CHEF),
        member('me', 'Moi', AllianceRole.OFFICIER),
        member('p3', 'Recrue', AllianceRole.MEMBRE),
      ]
      renderWithQuery(<MyAlliance alliance={myAlliance(AllianceRole.OFFICIER, members)} viewerId="me" />)

      expect(screen.getAllByRole('button', { name: 'Exclure' })).toHaveLength(1)
      expect(screen.queryByRole('button', { name: 'Promouvoir' })).toBeNull()
      expect(screen.queryByRole('button', { name: 'Dissoudre' })).toBeNull()
      expect(screen.queryByRole('button', { name: 'Modifier la description' })).toBeNull()

      await user.click(screen.getByRole('button', { name: 'Quitter l\'alliance' }))
      expect(screen.getByText('Vous devrez attendre 24 h avant d\'en rejoindre une autre.')).toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'Confirmer ?' }))

      await waitFor(() => expect(leave).toHaveBeenCalledWith('tok'))
      expect(radioInfo).toHaveBeenCalledWith('Vous avez quitté l\'alliance')
    })

    it('hides invitations and applications from a plain member', () => {
      const members = [ member('chef', 'Cheffe', AllianceRole.CHEF), member('me', 'Moi', AllianceRole.MEMBRE) ]
      renderWithQuery(<MyAlliance alliance={myAlliance(AllianceRole.MEMBRE, members)} viewerId="me" />)

      expect(screen.queryByLabelText('Joueur à inviter')).toBeNull()
      expect(screen.queryByRole('heading', { name: 'Candidatures' })).toBeNull()
      expect(screen.queryByRole('button', { name: 'Exclure' })).toBeNull()
    })

    it('invites a player by trimmed name and clears the field', async () => {
      const invite = vi.spyOn(client.alliance, 'invite').mockResolvedValue(ok() as never)
      const user = userEvent.setup()
      renderWithQuery(<MyAlliance alliance={myAlliance(AllianceRole.OFFICIER)} viewerId="me" />)

      expect(screen.getByRole('button', { name: 'Inviter' })).toBeDisabled()
      await user.type(screen.getByLabelText('Joueur à inviter'), '  Nouvelle  ')
      await user.click(screen.getByRole('button', { name: 'Inviter' }))

      await waitFor(() => expect(invite).toHaveBeenCalledWith('tok', { player_name: 'Nouvelle' }))
      await waitFor(() => expect(screen.getByLabelText('Joueur à inviter')).toHaveValue(''))
      expect(radioInfo).toHaveBeenCalledWith('Invitation envoyée')
    })

    it('accepts or refuses received applications, showing their message', async () => {
      vi.mocked(client.alliance.listApplications).mockResolvedValue(ok({
        received: [
          { id: 'ap1', player: { id: 'p7', name: 'Candidate' }, created_at: Date.now(), message: 'Je viens du sud.' },
          { id: 'ap2', player: { id: 'p8', name: 'Autre' }, created_at: Date.now(), message: null },
        ],
        sent: [],
      }) as never)
      const accept = vi.spyOn(client.alliance, 'acceptApplication').mockResolvedValue(ok() as never)
      const refuse = vi.spyOn(client.alliance, 'refuseApplication').mockResolvedValue(ok() as never)
      const user = userEvent.setup()
      renderWithQuery(<MyAlliance alliance={myAlliance(AllianceRole.CHEF)} viewerId="me" />)

      expect(await screen.findByText('Je viens du sud.')).toBeInTheDocument()
      const section = screen.getByRole('heading', { name: 'Candidatures' }).parentElement as HTMLElement
      const [ first, second ] = Array.from(section.querySelectorAll('li')) as HTMLElement[]
      await user.click(within(first).getByRole('button', { name: 'Accepter' }))
      await user.click(within(second).getByRole('button', { name: 'Refuser' }))

      await waitFor(() => expect(accept).toHaveBeenCalledWith('tok', { application_id: 'ap1' }))
      await waitFor(() => expect(refuse).toHaveBeenCalledWith('tok', { application_id: 'ap2' }))
    })

    it('says when no application waits', async () => {
      renderWithQuery(<MyAlliance alliance={myAlliance(AllianceRole.CHEF)} viewerId="me" />)

      expect(await screen.findByText('Aucune candidature en attente.')).toBeInTheDocument()
    })

    it('lets the chef edit the description, or cancel the edit', async () => {
      const update = vi.spyOn(client.alliance, 'updateDescription').mockResolvedValue(ok() as never)
      const user = userEvent.setup()
      renderWithQuery(<MyAlliance alliance={myAlliance(AllianceRole.CHEF)} viewerId="me" />)

      await user.click(screen.getByRole('button', { name: 'Modifier la description' }))
      await user.click(screen.getByRole('button', { name: 'Annuler' }))
      expect(screen.queryByLabelText('Description de l\'alliance')).toBeNull()

      await user.click(screen.getByRole('button', { name: 'Modifier la description' }))
      const field = screen.getByLabelText('Description de l\'alliance')
      expect(field).toHaveValue('Nous tenons le delta.')
      await user.clear(field)
      await user.type(field, 'Nous tenons le fleuve.')
      await user.click(screen.getByRole('button', { name: 'Enregistrer' }))

      await waitFor(() => expect(update).toHaveBeenCalledWith('tok', { description: 'Nous tenons le fleuve.' }))
      await waitFor(() => expect(screen.queryByLabelText('Description de l\'alliance')).toBeNull())
    })

    it('tells a chef with members to hand over before leaving, and dissolves', async () => {
      const dissolve = vi.spyOn(client.alliance, 'dissolve').mockResolvedValue(ok() as never)
      const user = userEvent.setup()
      renderWithQuery(<MyAlliance alliance={myAlliance(AllianceRole.CHEF)} viewerId="me" />)

      expect(screen.getByText('Pour quitter l\'alliance, nommez d\'abord un autre chef.')).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Quitter l\'alliance' })).toBeNull()
      await user.click(screen.getByRole('button', { name: 'Dissoudre' }))
      await user.click(screen.getByRole('button', { name: 'Confirmer ?' }))

      await waitFor(() => expect(dissolve).toHaveBeenCalledWith('tok'))
      expect(radioInfo).toHaveBeenCalledWith('Alliance dissoute')
    })

    it('shows a lone chef without the hand-over notice and without a description', () => {
      const alliance = { ...(myAlliance(AllianceRole.CHEF, [ member('me', 'Moi', AllianceRole.CHEF) ]) as object), description: '' } as never
      renderWithQuery(<MyAlliance alliance={alliance} viewerId="me" />)

      expect(screen.getByText('Pas de description.')).toBeInTheDocument()
      expect(screen.queryByText('Pour quitter l\'alliance, nommez d\'abord un autre chef.')).toBeNull()
      expect(screen.queryByRole('heading', { name: 'Routes reçues' })).toBeNull()
    })

    it('shows the alliance ranks once it has enough members', async () => {
      vi.mocked(client.ranking.me).mockResolvedValue(ok({
        positions: [
          { kind: RankingKind.ALLIANCE, entity_id: 'a1', category: RankingCategory.GLOBAL, rank: 4, rank_change_24h: 2, points: 1500, page: 1 },
          { kind: RankingKind.PLAYER, entity_id: 'me', category: RankingCategory.GLOBAL, rank: 9, rank_change_24h: null, points: 10, page: 1 },
        ],
      }) as never)
      renderWithQuery(<MyAlliance alliance={myAlliance(AllianceRole.CHEF)} viewerId="me" />)

      const ranks = await screen.findByRole('region', { name: 'Classement de l\'alliance' })
      expect(within(ranks).getAllByRole('listitem')).toHaveLength(1)
      expect(ranks).toHaveTextContent('4')
    })

    it('refuses the routes of an ally', async () => {
      const setRefusals = vi.spyOn(client.route, 'setRefusals').mockResolvedValue(ok({ refused_player_ids: [ 'p2' ] }) as never)
      const user = userEvent.setup()
      renderWithQuery(<MyAlliance alliance={myAlliance(AllianceRole.MEMBRE)} viewerId="me" routeRefusals={[ 'p3' ]} />)

      expect(screen.getByLabelText('Refuser les routes de Recrue')).toBeChecked()
      await user.click(screen.getByLabelText('Refuser les routes de Officière'))

      await waitFor(() => expect(setRefusals).toHaveBeenCalledWith('tok', { refused_player_ids: [ 'p3', 'p2' ] }))
    })
  })
})
