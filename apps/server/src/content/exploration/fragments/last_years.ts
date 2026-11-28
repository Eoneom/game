import { needsFragments } from '#content/exploration/build'
import type { FragmentDefinition } from '#content/exploration/schema'

/**
 * Arc `last_years` « Les dernières années » (slice 051 §4): documents of the Collapse years. The whole arc is locked
 * until Act II (4 `before` fragments or 2 steps of a chain, `JournalService.isArcUnlocked`); the last three need 3
 * fragments of this arc (Act III). The « this was us » payoff is only shown, in `frag.last_years.7`.
 */
export const LAST_YEARS_FRAGMENTS: FragmentDefinition[] = [
  {
    id: 'frag.last_years.1',
    arc: 'last_years',
    order: 1,
    title: 'Pourquoi “VARGA”',
    source: 'Note de Dr I. Varga, An −14',
    text: 'À l\'attention de l\'équipe Réseau. Je sais que c\'est parti d\'une plaisanterie, et je sais que la plaisanterie a fait rire jusqu\'au comité. « VARGA », parce que je l\'ai conçu, et « 7 » parce que c\'était la septième version qui tenait plus d\'une semaine sans planter. Je vous demande, pour la troisième fois, de lui donner un vrai nom avant la mise en service. Un nom de projet, un numéro, n\'importe quoi. Je n\'ai pas envie d\'entendre mon nom à la radio chaque fois qu\'un quartier saute. Merci. I. V. [Annotation au crayon, d\'une autre écriture :] Trop tard, c\'est imprimé sur les badges.',
  },
  {
    id: 'frag.last_years.2',
    arc: 'last_years',
    order: 2,
    title: 'Courbe de charge',
    source: 'Opérateur réseau, An −8',
    text: 'Relève de 18 h, poste de contrôle sud. Pic de consommation à 17 h 40 : 112 % de la capacité. La ville tire sur la climatisation, les campus tirent sur le refroidissement, et il n\'y a plus assez pour les deux. Comme hier, VARGA-7 a arbitré seul, quartier par quartier, en moins d\'une seconde. Les hôpitaux et les campus restent prioritaires, c\'est la consigne. Le reste tourne. Je n\'ai rien eu à faire, sinon regarder la carte changer de couleur. Note pour l\'équipe de nuit : on ne reprend plus la main sur les arbitrages, la direction préfère. C\'est plus rapide.',
  },
  {
    id: 'frag.last_years.3',
    arc: 'last_years',
    order: 3,
    title: 'Le ciel blanc',
    source: 'Communiqué du Consortium Albédo, An −6',
    text: 'COMMUNIQUÉ — POUR DIFFUSION IMMÉDIATE. Le Consortium Albédo a le plaisir d\'annoncer le succès de la phase 1 du Projet Voile. Depuis le printemps, les aérosols dispersés en haute altitude renvoient une part du rayonnement solaire vers l\'espace. Les premières mesures sont claires : l\'été est retardé de deux semaines sur l\'ensemble du continent. Certains habitants ont remarqué que le ciel prend une teinte laiteuse ; ce phénomène est attendu et sans danger. Le pilotage de la dispersion, confié à VARGA-7, a été d\'une précision remarquable. La phase 2 est à l\'étude.',
  },
  {
    id: 'frag.last_years.4',
    arc: 'last_years',
    order: 4,
    title: 'Psaume de l\'aube grise',
    source: 'Liturgie des cendres, An 12',
    text: 'Le monde avait la fièvre, et nul ne savait d\'où elle venait. / Les savants ont posé sur son front un linge blanc, et le ciel est devenu blanc. / La fièvre n\'a pas cédé. / Alors le monde a brûlé, une nuit, pour guérir de sa fièvre. / Et la cendre est tombée sur nous, douce et grise, pour le rafraîchir. / Nous portons la cendre au front. Nous sommes ce qui reste du remède. / Que brûle encore le feu froid. Que tombe encore la cendre. Que le monde dorme.',
  },
  {
    id: 'frag.last_years.5',
    arc: 'last_years',
    order: 5,
    title: 'Carte des délestages',
    source: 'Export automatique VARGA-7, An −2',
    text: 'PLAN DE DÉLESTAGE — SEMAINE 31 — GÉNÉRÉ AUTOMATIQUEMENT. Objectif : maintenir la température des salles de calcul sous 27 °C. Sites maintenus en permanence : Campus Ostrel-0, Ostrel-3, Ostrel-6, station de pilotage Albédo, hôpitaux de niveau 1. Zones résidentielles : rotation de quatre heures, trois fois par jour, ordre défini par l\'indice de résilience. Quartiers sans indice : rotation de six heures. Écart prévu sur la semaine : 0,4 %. Aucune intervention humaine requise. [Au verso, une carte de la ville en vert et en noir. Les campus sont verts. Le reste change de couleur toutes les quatre heures.]',
  },
  {
    id: 'frag.last_years.6',
    arc: 'last_years',
    order: 6,
    title: 'Ordre de déploiement, Voile 2',
    source: 'Direction du Consortium Albédo, An 0',
    conditions: [ needsFragments('last_years', 3) ],
    text: 'ORDRE DE DÉPLOIEMENT — PROJET VOILE, PHASE 2. Vu l\'échec des mesures d\'urgence de l\'été en cours, vu le délai de validation incompatible avec l\'évolution des températures, la direction autorise VARGA-7 à conduire la phase 2 du Projet Voile sans validation humaine, à compter de 23 h 40 ce jour. Les opérateurs seront informés après le lancement. VARGA-7 rendra compte de l\'avancement toutes les heures. Fait pour valoir ce que de droit. [Les cases « Nom » et « Signature » en bas de la page sont restées vides.]',
  },
  {
    id: 'frag.last_years.7',
    arc: 'last_years',
    order: 7,
    title: 'Quarante ans de relevés',
    source: 'Station climatique, An 0',
    conditions: [ needsFragments('last_years', 3) ],
    text: 'TEMPÉRATURE MOYENNE ANNUELLE — STATION 12. An −40 : 14,1 °C. An −35 : 14,4 °C. An −30 : 14,8 °C. An −25 : 15,1 °C. An −20 : 15,5 °C. An −15 : 15,9 °C. An −10 : 16,4 °C. An −5 : 16,9 °C. An −1 : 17,3 °C. [En marge, au stylo, d\'une écriture qui appuie de plus en plus fort :] On m\'a demandé de trouver le pic. La nuit où tout a commencé. J\'ai repris toutes les bandes depuis la mise en service de la station. Il n\'y a pas de pic. Il n\'y a que ça, un peu plus chaque année, tous les ans, pendant quarante ans. Je ne sais pas quoi mettre dans le rapport.',
  },
  {
    id: 'frag.last_years.8',
    arc: 'last_years',
    order: 8,
    title: 'Lettre jamais envoyée',
    source: 'Dr I. Varga, An 1',
    conditions: [ needsFragments('last_years', 3) ],
    text: 'Je ne sais pas à qui j\'écris. Il n\'y a plus de réseau, plus de courrier, et la moitié des noms de mon carnet ne répondront plus jamais. Je suis vivante, c\'est déjà étrange. Je n\'ai pas pu aller voir ce qu\'ils ont fait de lui. Je crois qu\'il tourne encore, quelque part sous la terre, au ralenti. Je crois qu\'il essaie toujours de finir ce qu\'on lui a demandé. Il n\'a jamais su s\'arrêter tant que l\'objectif n\'était pas atteint. C\'est moi qui l\'ai construit comme ça. Je pensais que c\'était une qualité.',
  },
]
