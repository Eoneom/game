import { CombatStrategy } from '#core/combat/value/combat-strategy'
import { TroopCode } from '#core/troop/constant/code'
import { TroopRole } from '#core/troop/constant/role'
import {
  chainStart,
  delay,
  guardian,
  leave,
  lore,
  loss,
  needsRole,
  outcome,
  range,
  recruits,
  resources,
  skirmish,
} from '#content/exploration/build'
import type { SiteEventDefinition } from '#content/exploration/schema'

/** « Convoi échoué » (slice 051 §3). */
export const CONVOY_EVENTS: SiteEventDefinition[] = [
  {
    id: 'evt.convoy.01',
    site_type: 'convoy',
    title: 'Bordereaux Ostrel',
    text: 'Trois conteneurs couchés dans le fossé, portes cadenassées. Une pochette plastique est encore collée sur chacun : des bordereaux au logo d\'Ostrel, une ligne par caisse. Sur l\'un d\'eux, quelqu\'un a entouré une mention au feutre rouge : « instrument fragile ».',
    weight: 10,
    choices: [
      {
        id: 'careful',
        stance: 'careful',
        label: 'Inventorier les caisses',
        hint: 'Comparer les bordereaux au contenu, une caisse à la fois',
        outcomes: [
          outcome('manifest', 60, 'Le contenu ne correspond pas aux bordereaux. Glissé sous une caisse vide, un document explique pourquoi.', chainStart('any')),
          outcome('crates', 40, 'Les caisses tiennent leurs promesses : du plastique d\'emballage, propre et bien roulé.', resources({ plastic: range(400, 700) })),
        ],
      },
      {
        id: 'bold',
        stance: 'bold',
        label: 'Forcer les conteneurs scellés',
        hint: 'Tout ce qui est scellé vaut la peine, en principe',
        outcomes: [
          outcome('open', 60, 'Les cadenas sautent. Les conteneurs regorgent de matériel encore sous film.', resources({
            plastic: range(900, 1300),
            plasma: range(100),
          })),
          outcome('shift', 40, 'Un conteneur glisse dans le fossé au moment où la porte s\'ouvre. Vos troupes récupèrent ce qui a roulé dehors.', loss(0.1), resources({ plastic: range(500) })),
        ],
      },
      leave('Laisser les conteneurs'),
    ],
  },
  {
    id: 'evt.convoy.02',
    site_type: 'convoy',
    title: 'Les pillards du gué',
    text: 'Le convoi s\'est arrêté au bord d\'un gué. Sur l\'autre rive, des pillards ont installé un camp au milieu des camions : feux, tentes en bâche, sentinelles qui sifflent entre elles. Ils sont trop nombreux pour passer inaperçu.',
    weight: 10,
    choices: [
      {
        id: 'bold',
        stance: 'bold',
        label: 'Charger',
        hint: 'Les prendre de vitesse avant qu\'ils s\'organisent',
        outcomes: [
          outcome('charge', 1, 'Vos troupes traversent le gué au pas de course.', skirmish({
            guardians: [ guardian(TroopCode.PENITENT_HORDE, 20) ],
            strategy: CombatStrategy.OPENING_STRIKE,
            on_win: [
              resources({ plastic: range(700, 1100) }),
              recruits(TroopRole.CARRIER, 1, 2),
            ],
          })),
        ],
      },
      {
        id: 'careful',
        stance: 'careful',
        label: 'Contourner par la rive',
        hint: 'Un long détour, mais personne ne vous verra',
        outcomes: [ outcome('around', 1, 'Le détour prend du temps. Au bout de la rive, un camion isolé n\'a pas encore été vidé.', delay(20), resources({ plastic: range(200, 400) })) ],
      },
      leave('Faire demi-tour'),
    ],
  },
  {
    id: 'evt.convoy.03',
    site_type: 'convoy',
    title: 'La citerne',
    text: 'Une citerne d\'eau, intacte, posée de travers sur la chaussée. L\'essieu arrière est fendu. Quand on frappe la paroi, elle sonne plein. Le robinet de vidange est grippé, mais il tourne.',
    weight: 10,
    choices: [
      {
        id: 'careful',
        stance: 'careful',
        label: 'Remplir les bidons',
        hint: 'On emporte ce qu\'on peut porter',
        outcomes: [ outcome('fill', 1, 'Vos troupes remplissent tous les bidons disponibles.', resources({ water: range(40, 80) })) ],
      },
      {
        id: 'bold',
        stance: 'bold',
        label: 'Remorquer la citerne',
        hint: 'Toute l\'eau d\'un coup, si l\'essieu tient',
        requires: [ needsRole(TroopRole.CARRIER, 2) ],
        requirement_text: 'Il faut au moins 2 transporteurs',
        outcomes: [
          outcome('tow', 70, 'L\'essieu grince mais tient jusqu\'au bout. La citerne suit vos transporteurs.', resources({ water: range(90, 120) })),
          outcome('break', 30, 'L\'essieu cède au premier virage. La citerne se couche et l\'eau part dans le fossé.'),
        ],
      },
      leave('Laisser la citerne'),
    ],
  },
  {
    id: 'evt.convoy.04',
    site_type: 'convoy',
    title: 'Le chauffeur',
    text: 'Dans la cabine du dernier camion, un homme respire encore. Il a de la fièvre et une jambe qui ne tient plus. Il serre une enveloppe contre lui et demande, d\'une voix très calme, qu\'on la porte à quelqu\'un.',
    weight: 10,
    choices: [
      {
        id: 'careful',
        stance: 'careful',
        label: 'L\'écouter jusqu\'au bout',
        hint: 'Il n\'a plus beaucoup de temps',
        outcomes: [ outcome('listen', 1, 'Il parle jusqu\'à la nuit, puis se tait. L\'enveloppe contient une vieille feuille pliée en quatre, et sa gourde est pleine.', lore('before'), resources({ water: range(20) })) ],
      },
      {
        id: 'bold',
        stance: 'bold',
        label: 'Prendre la cargaison',
        hint: 'La remorque est pleine',
        outcomes: [ outcome('cargo', 1, 'Vos troupes vident la remorque. Quand elles repartent, la cabine est silencieuse.', resources({ plastic: range(800, 1100) })) ],
      },
      leave('Le laisser en paix'),
    ],
  },
  {
    id: 'evt.convoy.05',
    site_type: 'convoy',
    title: 'Pièces détachées',
    text: 'Des moteurs, des faisceaux de câbles, des panneaux entiers. Le convoi est une carcasse, mais une carcasse riche. Les boulons sont rongés ; tout ce qui n\'est pas soudé peut se démonter, avec de la patience et le bon outillage.',
    weight: 10,
    choices: [
      {
        id: 'careful',
        stance: 'careful',
        label: 'Démonter proprement',
        hint: 'Un récupérateur sait quoi garder et comment l\'emporter',
        requires: [ needsRole(TroopRole.SALVAGER, 1) ],
        requirement_text: 'Il faut au moins 1 récupérateur',
        outcomes: [ outcome('salvage', 1, 'Pièce par pièce, le convoi est démonté et trié.', resources({ plastic: range(700, 1000) })) ],
      },
      {
        id: 'bold',
        stance: 'bold',
        label: 'Tout arracher',
        hint: 'Plus vite, plus gros, et tant pis pour les doigts',
        outcomes: [
          outcome('rip', 75, 'Vos troupes arrachent tout ce qui dépasse et chargent pêle-mêle.', resources({ plastic: range(1000, 1400) })),
          outcome('crush', 25, 'Un moteur mal calé bascule de son support. Vos troupes repartent avec des blessés.', loss(0.1)),
        ],
      },
      leave('Laisser la carcasse'),
    ],
  },
]
