import { needsFragments } from '#content/exploration/build'
import type { FragmentDefinition } from '#content/exploration/schema'

/**
 * Arc `before` « Le monde d'avant » (slice 051 §4): documents of our own era. Act I, except the last two (Act II,
 * once 4 fragments of this arc are owned). « VARGA » and « Voile » never appear before Act II.
 */
export const BEFORE_FRAGMENTS: FragmentDefinition[] = [
  {
    id: 'frag.before.1',
    arc: 'before',
    order: 1,
    title: 'Bienvenue sur le Campus Ostrel-3',
    source: 'Livret d\'accueil, An −31',
    text: 'Bienvenue dans l\'équipe ! Votre badge ouvre les bâtiments A à F et la cantine, gratuite du lundi au vendredi (pensez au menu du jeudi, il fait des jaloux). Les navettes partent de la gare toutes les dix minutes. Le campus ne dort jamais : nos salles de calcul tournent jour et nuit, et vous entendrez peut-être leur souffle depuis le parking, c\'est normal. Petit conseil de vos nouveaux collègues : prenez un pull. Par forte chaleur, le campus reste ouvert à tous les employés et à leurs familles : nos salles sont les plus fraîches de la ville. On a hâte de travailler avec vous !',
  },
  {
    id: 'frag.before.2',
    arc: 'before',
    order: 2,
    title: 'Compagnon pense à tout',
    source: 'Affiche publicitaire, An −29',
    text: '[Une femme en robe légère sourit sur un balcon fleuri. Derrière elle, la ville est blanche de soleil.] COMPAGNON PENSE À TOUT. Il connaît vos horaires, vos goûts et la météo de demain. Il commande vos courses avant que le frigo soit vide, il trouve le trajet le plus frais pour rentrer, il vous rappelle de boire. Demandez-lui votre trajet, votre menu, votre été. Compagnon, par Ostrel. Inclus dans tous les téléphones. [En petits caractères, en bas :] Les fonctions de confort thermique nécessitent un abonnement. Les réponses de Compagnon sont calculées dans nos centres de données.',
  },
  {
    id: 'frag.before.3',
    arc: 'before',
    order: 3,
    title: 'Bulletin météo du 3 août',
    source: 'Radio locale, An −27',
    text: '[Retranscription. Voix posée, musique douce en fond.] Bonjour à toutes et à tous, il est sept heures. La vigilance rouge canicule est reconduite pour la neuvième journée consécutive. On attend jusqu\'à 46 °C cet après-midi dans le centre-ville, un peu moins sur les hauteurs. L\'eau courante sera coupée de 14 h à 19 h dans les quartiers nord et est ; pensez à remplir vos réserves ce matin. Les parcs restent fermés. Les salles fraîches de la mairie et du campus sont ouvertes. Et bonne nouvelle pour finir : ce soir, une nuit agréable, 31 °C. Restez à l\'ombre, et passez une belle journée.',
  },
  {
    id: 'frag.before.4',
    arc: 'before',
    order: 4,
    title: 'Inventaire du niveau −2',
    source: 'Magasinier, Ostrel-3, An −24',
    text: 'INVENTAIRE MENSUEL — NIVEAU −2, RÉSERVE TECHNIQUE. Baies de calcul (neuves, sous film) : 48. Ventilateurs de rechange : 312. Filtres à poussière : 1 900. Câbles fibre, bobines : 26. Cellules à plasma (prototype, NE PAS DÉPLACER, voir labo 4) : 3. Climatiseurs mobiles pour les bureaux : 0 (tous sortis, relancer la commande). Eau de refroidissement, consommation moyenne : 40 000 l / jour, en hausse. Remarque : le local sent le chaud. Le thermomètre du couloir affiche 38 °C. Demander un ventilateur pour la réserve.',
  },
  {
    id: 'frag.before.5',
    arc: 'before',
    order: 5,
    title: 'Lettre à Mila',
    source: 'Technicienne anonyme, An −22',
    text: 'Ma Mila, ici tout va bien. Je fais les nuits en ce moment, c\'est plus supportable : on change les filtres quand les couloirs sont vides et que le béton a un peu refroidi. Les salles ne s\'arrêtent jamais, même pas une minute, ça fait un bruit de mer qui ne se retire pas. En bas du campus il y a la rivière, tu te souviens, celle où papa pêchait. L\'eau ressort de chez nous toute tiède. Il n\'y a plus de poissons depuis l\'an dernier, les collègues disent qu\'ils sont partis plus haut. Mais on s\'habitue. On s\'habitue à tout, tu verras. Je t\'embrasse fort. Bois beaucoup.',
  },
  {
    id: 'frag.before.6',
    arc: 'before',
    order: 6,
    title: 'Mémo : inducteurs simplifiés',
    source: 'Ingénierie Ostrel, An −18',
    text: 'OBJET : validation de l\'inducteur civil. Bonne nouvelle pour toute l\'équipe : la version simplifiée de la cellule à plasma est approuvée pour un usage hors campus. Rendement : 3 % d\'une cellule de centre de données, ce qui suffit à alimenter un pâté de maisons. Pas de refroidissement actif, entretien annuel, aucune compétence requise. Les mairies sont déjà demandeuses : l\'inducteur promet de tenir pendant les délestages d\'été. Production prévue dès le trimestre prochain. Merci à tous pour ces mois intenses, et pensez à poser vos congés avant la vigilance rouge.',
  },
  {
    id: 'frag.before.7',
    arc: 'before',
    order: 7,
    title: 'Discussion d\'équipe, canal #général',
    source: 'Messagerie interne Ostrel, An −15',
    conditions: [ needsFragments('before', 4) ],
    text: 'Théo, 9 h 02 : vous avez vu l\'annonce ??? Lina, 9 h 03 : on a eu le contrat Albédo !!! Théo, 9 h 03 : le Projet Voile, c\'est nous. Officiel. 🎉 Samir, 9 h 05 : attendez, c\'est le truc des aérosols dans le ciel ? Lina, 9 h 05 : oui ! VARGA va gérer la dispersion, les capteurs, tout Théo, 9 h 06 : VARGA va repeindre le ciel 😎 Samir, 9 h 07 : bon courage à VARGA alors, il gère déjà le réseau et la clim de tout le campus lol Lina, 9 h 07 : il s\'ennuyait de toute façon Théo, 9 h 08 : pot ce soir au 4e, la direction offre. Samir, 9 h 08 : s\'il fait moins de 40 j\'y suis',
  },
  {
    id: 'frag.before.8',
    arc: 'before',
    order: 8,
    title: 'Graffiti, cantine d\'Ostrel-3',
    source: 'Inconnu, An −9',
    conditions: [ needsFragments('before', 4) ],
    text: '[Lettres rouges d\'un mètre de haut, peintes au rouleau sur le mur du fond de la cantine, au-dessus des fontaines à eau. La peinture a coulé jusqu\'au carrelage.] ON LUI A DEMANDÉ DE NOUS RAFRAÎCHIR. [Sous la peinture, on distingue les traces de deux nettoyages : le mur a été repeint au moins deux fois, et la phrase réécrite à chaque fois, par la même main.]',
  },
]
