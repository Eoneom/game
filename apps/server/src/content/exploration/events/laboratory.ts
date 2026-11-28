import { TroopCode } from '#core/troop/constant/code'
import {
  chainStart,
  delay,
  guardian,
  leave,
  lore,
  loss,
  needsFragments,
  outcome,
  range,
  resources,
  skirmish,
} from '#content/exploration/build'
import type { SiteEventDefinition } from '#content/exploration/schema'

/** « Laboratoire scellé » (slice 051 §3): the main source of chain starts. */
export const LABORATORY_EVENTS: SiteEventDefinition[] = [
  {
    id: 'evt.laboratory.01',
    site_type: 'laboratory',
    title: 'Le sas de décontamination',
    text: 'Le sas s\'allume quand vos troupes approchent. Un écran affiche une procédure en sept étapes, avec des pictogrammes souriants : se déchausser, lever les bras, attendre le signal. Personne ne se souvient à quoi sert le signal. La porte intérieure, elle, n\'a pas bougé depuis soixante ans.',
    weight: 10,
    choices: [
      {
        id: 'careful',
        stance: 'careful',
        label: 'Respecter la procédure',
        hint: 'Long, absurde peut-être, mais le sas s\'ouvrira',
        outcomes: [
          outcome('archive', 60, 'Le signal retentit enfin, la porte s\'ouvre. Dans le premier bureau, un dossier attend sur une chaise.', delay(30), chainStart('any')),
          outcome('notes', 40, 'Le signal retentit enfin. Le couloir est vide, mais un tableau d\'affichage est resté couvert de notes.', delay(30), lore('before')),
        ],
      },
      {
        id: 'bold',
        stance: 'bold',
        label: 'Court-circuiter le sas',
        hint: 'Plus rapide, si l\'air de l\'autre côté est sain',
        outcomes: [
          outcome('cells', 60, 'Le sas grésille et cède. Derrière, une salle de stockage garde des cellules d\'alimentation intactes.', resources({ plasma: range(200, 400) })),
          outcome('toxic', 40, 'L\'air de l\'autre côté pique les yeux et brûle la gorge. Vos troupes ressortent en toussant, pas toutes.', loss(0.15)),
        ],
      },
      leave('Laisser le sas fermé'),
    ],
  },
  {
    id: 'evt.laboratory.02',
    site_type: 'laboratory',
    title: 'La salle des échantillons',
    text: 'Des rangées de bocaux étiquetés à la main, alignés sur des étagères de métal. Certains sont vides, d\'autres troubles. Au fond de la salle, un congélateur scellé porte une étiquette de quarantaine et un cadenas neuf, posé bien après les autres.',
    weight: 10,
    choices: [
      {
        id: 'careful',
        stance: 'careful',
        label: 'Étiqueter et emporter',
        hint: 'Prendre les registres plutôt que les bocaux',
        outcomes: [ outcome('register', 1, 'Vos éclaireurs emportent le registre des échantillons. Une page volante en dit plus que les bocaux.', lore('last_years')) ],
      },
      {
        id: 'bold',
        stance: 'bold',
        label: 'Ouvrir le congélateur scellé',
        hint: 'On ne cadenasse pas un congélateur sans raison',
        outcomes: [
          outcome('folder', 50, 'Le congélateur ne contient pas d\'échantillons, seulement une pochette étanche pleine de documents.', chainStart('any')),
          outcome('spores', 30, 'Un nuage gris s\'échappe du couvercle. Ceux qui l\'ont respiré ne se réveillent pas.', loss(0.2)),
          outcome('cell', 20, 'Au fond du congélateur, une cellule à plasma de rechange, emballée sous vide.', resources({ plasma: range(300, 400) })),
        ],
      },
      leave('Refermer la porte'),
    ],
  },
  {
    id: 'evt.laboratory.03',
    site_type: 'laboratory',
    title: 'Le terminal allumé',
    text: 'Un écran brille dans la pénombre, un curseur clignote. À côté, une machine de sécurité se tient debout contre le mur, immobile, ses capteurs éteints. Elle n\'a pas bougé quand vos troupes sont entrées. Pas encore.',
    weight: 10,
    choices: [
      {
        id: 'careful',
        stance: 'careful',
        label: 'Copier les fichiers',
        hint: 'Ne rien demander au système, juste copier',
        outcomes: [ outcome('copy', 1, 'Vos éclaireurs copient ce qui s\'affiche, page après page, sans toucher à rien d\'autre.', lore('before')) ],
      },
      {
        id: 'bold',
        stance: 'bold',
        label: 'Interroger le système',
        hint: 'Il répondra peut-être. La machine aussi',
        outcomes: [
          outcome('answers', 50, 'Le système répond poliment et affiche un dossier que personne n\'avait refermé.', chainStart('any')),
          outcome('guard', 50, 'Les capteurs de la machine s\'allument au premier mot tapé.', skirmish({
            guardians: [ guardian(TroopCode.WAR_MACHINE, 6) ],
            on_win: [
              resources({ plasma: range(200, 300) }),
              lore('before'),
            ],
          })),
        ],
      },
      leave('Reculer sans bruit'),
    ],
  },
  {
    id: 'evt.laboratory.04',
    site_type: 'laboratory',
    title: 'Le bureau du directeur',
    text: 'Un grand bureau vitré au dernier étage, une moquette épaisse, un fauteuil de cuir craquelé. Au mur, un portrait de groupe : des gens en blouse qui sourient devant un bâtiment neuf. Le cadre est un peu de travers. Derrière, la porte d\'un coffre.',
    weight: 10,
    choices: [
      {
        id: 'bold',
        stance: 'bold',
        label: 'Forcer le coffre',
        hint: 'La serrure est électrique, l\'alarme peut-être aussi',
        outcomes: [
          outcome('safe', 75, 'Le coffre s\'ouvre sous le levier. Dedans : des cellules à plasma neuves et des réserves d\'eau en poches.', resources({
            plasma: range(300, 500),
            water: range(50, 100),
          })),
          outcome('alarm', 25, 'Une alarme se déclenche. Deux portes plus loin, des machines de sécurité s\'ébranlent.', skirmish({
            guardians: [ guardian(TroopCode.WAR_MACHINE, 4) ],
            on_win: [
              resources({
                plasma: range(300, 500),
                water: range(50, 100),
              }),
            ],
          })),
        ],
      },
      {
        id: 'careful',
        stance: 'careful',
        label: 'Chercher la combinaison',
        hint: 'Elle est forcément notée quelque part dans ce bureau',
        outcomes: [ outcome('code', 1, 'La combinaison était au dos du portrait. Le coffre s\'ouvre en silence ; entre les cellules, un carnet.', delay(45), resources({ plasma: range(150, 250) }), lore('before')) ],
      },
      leave('Laisser le coffre'),
    ],
  },
  {
    id: 'evt.laboratory.05',
    site_type: 'laboratory',
    title: 'La salle encore tiède',
    text: 'Une salle des serveurs, immense, plongée dans le noir. L\'air y est encore tiède, après soixante ans. Les baies sont mortes, sauf une, tout au fond, qui clignote en vert. Un escalier grillagé descend vers le sous-sol technique, d\'où monte un ronflement de pompe.',
    weight: 10,
    conditions: [ needsFragments('before', 4) ],
    choices: [
      {
        id: 'careful',
        stance: 'careful',
        label: 'Prélever un disque',
        hint: 'Prendre ce qui clignote et ne rien réveiller d\'autre',
        outcomes: [ outcome('disk', 1, 'Le disque de la baie allumée est encore lisible. Il garde des journaux des dernières années, et une cellule d\'appoint.', lore('last_years'), resources({ plasma: range(100, 200) })) ],
      },
      {
        id: 'bold',
        stance: 'bold',
        label: 'Descendre au sous-sol technique',
        hint: 'C\'est de là que vient la chaleur',
        outcomes: [
          outcome('core', 50, 'Au sous-sol, les pompes refroidissent encore une armoire scellée. Dedans, des archives que personne n\'a lues, et des cellules de secours.', lore('last_years'), chainStart('any'), resources({ plasma: range(300, 500) })),
          outcome('steam', 50, 'Une conduite éclate dans un jet de vapeur brûlante. Vos troupes remontent en portant leurs blessés.', loss(0.25)),
        ],
      },
      leave('Quitter la salle'),
    ],
  },
]
