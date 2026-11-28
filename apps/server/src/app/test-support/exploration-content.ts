import {
  buildExplorationContent,
  type ExplorationContent,
} from '#content/exploration/index'
import { SITE_TYPES } from '#content/exploration/site-types'
import type {
  FragmentDefinition,
  SiteEventDefinition,
} from '#content/exploration/schema'
import {
  chainStart,
  guardian,
  leave,
  loss,
  lore,
  needsFragments,
  needsRole,
  outcome,
  range,
  resources,
  skirmish,
} from '#content/exploration/build'
import { FactionCode } from '#core/faction/constant/code'
import { TroopCode } from '#core/troop/constant/code'
import { TroopRole } from '#core/troop/constant/role'

const fragment = (id: string, arc: string, order: number, text = 'Un document.'): FragmentDefinition => ({
  id,
  arc: arc as FragmentDefinition['arc'],
  order,
  title: `Titre ${id}`,
  source: 'Source',
  text,
})

const stepEvent = (step: number): SiteEventDefinition => ({
  id: `evt.mother_compass.0${step}`,
  site_type: 'trace',
  title: `Étape ${step}`,
  text: 'Une piste.',
  weight: 1,
  choices: [
    {
      id: 'careful',
      stance: 'careful',
      label: 'Fouiller',
      outcomes: [
        outcome('found', 1, 'Trouvé.', {
          kind: 'fragment',
          id: `frag.mother_compass.${step}`,
        }),
      ],
    },
    leave('Partir'),
  ],
})

/**
 * A small exploration pack for command tests (slice 049): deterministic bunker events, a trouvaille, a laboratory
 * event with a chain start and a guardian skirmish, and a 5-step rebuild chain whose sites reveal each other.
 */
export const fixtureExplorationContent = (): ExplorationContent => buildExplorationContent({
  site_types: SITE_TYPES,
  events: [
    {
      id: 'evt.bunker.01',
      site_type: 'bunker',
      title: 'La porte',
      text: 'Une porte.',
      weight: 1,
      choices: [
        {
          id: 'bold',
          stance: 'bold',
          label: 'Forcer',
          requires: [ needsRole(TroopRole.COMBAT, 1) ],
          requirement_text: 'Il faut une unité de combat',
          outcomes: [ outcome('stock', 1, 'Le stock.', resources({ plastic: range(1000) })) ],
        },
        {
          id: 'careful',
          stance: 'careful',
          label: 'Ramper',
          outcomes: [
            outcome('crawl', 1, 'La gaine.', resources({
              plastic: range(500),
              water: range(10) 
            }), lore('before')) 
          ],
        },
        leave('Partir'),
      ],
    },
    {
      id: 'evt.bunker.02',
      site_type: 'bunker',
      title: 'La suite',
      text: 'Pour ceux qui ont lu.',
      weight: 1,
      conditions: [ needsFragments('before', 1) ],
      choices: [
        {
          id: 'careful',
          stance: 'careful',
          label: 'Lire',
          outcomes: [ outcome('read', 1, 'Lu.', lore('before')) ],
        },
        leave('Partir'),
      ],
    },
    {
      id: 'evt.laboratory.01',
      site_type: 'laboratory',
      title: 'Le terminal',
      text: 'Un écran.',
      weight: 1,
      choices: [
        {
          id: 'careful',
          stance: 'careful',
          label: 'Copier',
          outcomes: [ outcome('chain', 1, 'Un dossier.', chainStart('any')) ],
        },
        {
          id: 'bold',
          stance: 'bold',
          label: 'Interroger',
          outcomes: [
            outcome('guard', 1, 'La machine s\'éveille.', skirmish({
              guardians: [ guardian(TroopCode.WAR_MACHINE, 40) ],
              on_win: [ resources({ plasma: range(100) }) ],
              on_loss: [ loss(0.9) ],
            })),
          ],
        },
        leave('Partir'),
      ],
    },
    {
      id: 'evt.trouvaille.01',
      site_type: 'trouvaille',
      title: 'Gourde',
      text: 'Une gourde.',
      weight: 1,
      choices: [
        {
          id: 'auto',
          stance: 'careful',
          label: 'Prendre',
          outcomes: [ outcome('flask', 1, 'De l\'eau.', resources({ water: range(20) })) ],
        },
      ],
    },
  ],
  fragments: [
    fragment('frag.before.1', 'before', 1),
    fragment('frag.before.2', 'before', 2),
    fragment('frag.mother_compass.1', 'mother_compass', 1, 'Le relais est à {distance} cases {direction}, vers ({x}, {y}).'),
    fragment('frag.mother_compass.2', 'mother_compass', 2, 'La suite vers ({x}, {y}).'),
    fragment('frag.mother_compass.3', 'mother_compass', 3, 'Encore ({x}, {y}).'),
    fragment('frag.mother_compass.4', 'mother_compass', 4, 'Presque ({x}, {y}).'),
    fragment('frag.mother_compass.5', 'mother_compass', 5),
  ],
  chains: [
    {
      id: 'mother_compass',
      relic: 'mother_compass',
      acquisition: 'rebuild',
      title: 'La Boussole-Mère',
      faction_flavour: FactionCode.THE_CONFEDERATION,
      steps: [
        {
          step: 1,
          fragment_id: 'frag.mother_compass.1',
          site_type: 'trace',
          site_name: 'Dernier relais',
          anchor: { distance: range(5, 6) },
        },
        ...[
          2,
          3,
          4,
        ].map(step => ({
          step,
          fragment_id: `frag.mother_compass.${step}`,
          site_type: 'trace' as const,
          site_name: `Piste ${step + 1}`,
          anchor: { distance: range(4, 5) },
          event: stepEvent(step),
        })),
        {
          step: 5,
          fragment_id: 'frag.mother_compass.5',
          event: stepEvent(5),
        },
      ],
    },
  ],
  world_entries: [],
})
