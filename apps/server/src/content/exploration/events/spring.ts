import { TroopCode } from '#core/troop/constant/code'
import { TroopRole } from '#core/troop/constant/role'
import {
  depleteSite,
  guardian,
  leave,
  loss,
  outcome,
  range,
  recruits,
  resources,
  skirmish,
} from '#content/exploration/build'
import type { SiteEventDefinition } from '#content/exploration/schema'

/** « Source souterraine » (slice 051 §3). */
export const SPRING_EVENTS: SiteEventDefinition[] = [
  {
    id: 'evt.spring.01',
    site_type: 'spring',
    title: 'Eau claire',
    text: 'Un bassin de pierre, à l\'ombre d\'un rocher. L\'eau est si claire qu\'on voit chaque caillou du fond, et si froide qu\'elle fait mal aux dents. Elle remonte doucement d\'une fissure, sans un bruit.',
    weight: 10,
    choices: [
      {
        id: 'careful',
        stance: 'careful',
        label: 'Filtrer et remplir',
        hint: 'Prendre ce qu\'il faut, laisser la source tranquille',
        outcomes: [ outcome('fill', 1, 'Vos troupes filtrent l\'eau au tissu et remplissent les bidons.', resources({ water: range(50, 90) })) ],
      },
      {
        id: 'bold',
        stance: 'bold',
        label: 'Pomper tout le bassin',
        hint: 'Toute l\'eau d\'un coup, au risque de tarir la fissure',
        outcomes: [
          outcome('pump', 50, 'Le bassin se vide, puis se remplit lentement derrière vous.', resources({ water: range(100, 160) })),
          outcome('dry', 50, 'Le bassin se vide et la fissure ne donne plus rien. La source est tarie.', resources({ water: range(100, 160) }), depleteSite()),
        ],
      },
      leave('Laisser la source à d\'autres'),
    ],
  },
  {
    id: 'evt.spring.02',
    site_type: 'spring',
    title: 'La lueur sous l\'eau',
    text: 'Au fond du bassin, une lueur bleue pulse doucement. Une vieille cellule à plasma est à demi enterrée dans la vase ; sa coque fendue laisse échapper des dépôts lumineux qui s\'accrochent aux pierres. Sur les bords, ils forment une croûte qui scintille.',
    weight: 10,
    choices: [
      {
        id: 'careful',
        stance: 'careful',
        label: 'Recueillir les dépôts au bord',
        hint: 'Gratter la croûte sans entrer dans l\'eau',
        outcomes: [ outcome('scrape', 1, 'Vos troupes grattent la croûte lumineuse et la mettent en sacs.', resources({ plasma: range(100, 200) })) ],
      },
      {
        id: 'bold',
        stance: 'bold',
        label: 'Plonger',
        hint: 'Les plus gros dépôts sont au fond, autour de la cellule',
        outcomes: [
          outcome('dive', 70, 'Les plongeurs remontent les dépôts du fond, gros comme des poings.', resources({ plasma: range(250, 450) })),
          outcome('burn', 30, 'L\'eau près de la cellule brûle sans être chaude. Certains plongeurs ne remontent pas.', loss(0.1)),
        ],
      },
      leave('Ne pas s\'approcher'),
    ],
  },
  {
    id: 'evt.spring.03',
    site_type: 'spring',
    title: 'Les gardiens du puits',
    text: 'Un village s\'est construit autour de la source : des cabanes de tôle, un potager, une margelle neuve. Des hommes armés de lances et de vieux fusils barrent le chemin du puits. Leur chef dit que l\'eau se paie, ou se mérite.',
    weight: 10,
    choices: [
      {
        id: 'careful',
        stance: 'careful',
        label: 'Commercer',
        hint: 'Échanger quelques nouvelles et un peu de travail',
        outcomes: [ outcome('trade', 1, 'Le marché est conclu. Les villageois remplissent vos bidons, et deux jeunes décident de partir avec vos troupes.', resources({ water: range(40, 70) }), recruits(TroopRole.CARRIER, 1, 2)) ],
      },
      {
        id: 'bold',
        stance: 'bold',
        label: 'Prendre le puits',
        hint: 'Le village a des réserves, et une milice',
        outcomes: [
          outcome('raid', 1, 'La milice du village se range devant la margelle.', skirmish({
            guardians: [ guardian(TroopCode.LEGIONNAIRE, 15) ],
            on_win: [ resources({ water: range(120, 200) }) ],
          })),
        ],
      },
      leave('Saluer le village et repartir'),
    ],
  },
]
