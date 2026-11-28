import {
  lore,
  outcome,
  range,
  resources,
  revealArea,
} from '#content/exploration/build'
import type { SiteEventDefinition } from '#content/exploration/schema'

/** « Trouvailles » (slice 051 §3): one-shot finds of plain explores, resolved at arrival without a choice. */
export const TROUVAILLE_EVENTS: SiteEventDefinition[] = [
  {
    id: 'evt.trouvaille.01',
    site_type: 'trouvaille',
    title: 'Cache de contrebandier',
    text: 'Sous une dalle descellée, vos éclaireurs trouvent un trou maçonné, sec, bien caché. Quelqu\'un y rangeait ses affaires et n\'est jamais revenu les chercher.',
    weight: 10,
    choices: [
      {
        id: 'auto',
        stance: 'careful',
        label: 'Ouvrir la cache',
        outcomes: [ outcome('stash', 1, 'La cache contient des rouleaux de plastique, soigneusement ficelés.', resources({ plastic: range(200, 400) })) ],
      },
    ],
  },
  {
    id: 'evt.trouvaille.02',
    site_type: 'trouvaille',
    title: 'Sac de semences',
    text: 'Accroché à une branche, à l\'abri des rongeurs, un sac de toile cirée. Dedans, des sachets de spores et de semences, chacun étiqueté au crayon.',
    weight: 10,
    choices: [
      {
        id: 'auto',
        stance: 'careful',
        label: 'Prendre le sac',
        outcomes: [ outcome('seeds', 1, 'Les sachets sont encore secs. Ils feront de bonnes cultures.', resources({ mushroom: range(200, 400) })) ],
      },
    ],
  },
  {
    id: 'evt.trouvaille.03',
    site_type: 'trouvaille',
    title: 'Batterie oubliée',
    text: 'Coincée sous les racines d\'un arbre, une cellule d\'appoint dans son boîtier de plastique jaune. Le témoin de charge s\'allume encore quand on appuie dessus.',
    weight: 10,
    choices: [
      {
        id: 'auto',
        stance: 'careful',
        label: 'Dégager la batterie',
        outcomes: [ outcome('battery', 1, 'La cellule est encore chargée de plasma.', resources({ plasma: range(40, 90) })) ],
      },
    ],
  },
  {
    id: 'evt.trouvaille.04',
    site_type: 'trouvaille',
    title: 'Feuillet déchiré',
    text: 'Le vent plaque une feuille contre la jambe d\'un éclaireur. Le papier est jauni, déchiré sur un bord, mais l\'encre se lit encore.',
    weight: 10,
    choices: [
      {
        id: 'auto',
        stance: 'careful',
        label: 'Ramasser la feuille',
        outcomes: [ outcome('page', 1, 'Vos éclaireurs glissent la feuille entre deux cartons pour la rapporter.', lore('before')) ],
      },
    ],
  },
  {
    id: 'evt.trouvaille.05',
    site_type: 'trouvaille',
    title: 'Gourde de métal',
    text: 'Une gourde de métal cabossée, posée sur un muret comme si on venait de l\'y laisser. Elle est pleine, et le bouchon tient.',
    weight: 10,
    choices: [
      {
        id: 'auto',
        stance: 'careful',
        label: 'Prendre la gourde',
        outcomes: [ outcome('flask', 1, 'L\'eau est claire et sans goût. Elle rentre avec vos troupes.', resources({ water: range(15, 30) })) ],
      },
    ],
  },
  {
    id: 'evt.trouvaille.06',
    site_type: 'trouvaille',
    title: 'Traces de pas',
    text: 'Des traces de pas fraîches dans la boue, celles de quelqu\'un qui connaissait bien le terrain. Elles évitent chaque fondrière et chaque ruine instable.',
    weight: 10,
    choices: [
      {
        id: 'auto',
        stance: 'careful',
        label: 'Suivre les traces',
        outcomes: [ outcome('tracks', 1, 'Les traces font le tour des environs. Vos éclaireurs en dressent la carte.', revealArea(2)) ],
      },
    ],
  },
]
