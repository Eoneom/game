# Slice 075 — Reports: unread first and readable details

**Status**: Implemented on `main` (slice 075).

**Index**: Rapports lisibles: unread reports first everywhere, an outcome word in the list, a one-sentence headline then key facts then details for every report type

## Summary

The owner asked for two things: every way into the reports should show the unread ones first, and a report's detail should make plain what happened.

**The problems today.**

1. **The inbox lands on « Tous », newest first** (`modules/communication/page.tsx` holds the read filter in component state, `undefined` by default). Unread rows glow amber, but they sit between read rows and nothing groups them. The filter is lost on every navigation, so a radio message's « Lire » or the Dock entry always reopens « Tous ».
2. **A list row only says the type and two coordinates.** It reads « Bataille · non lu », then « (12, 40) → (14, 41) ». A won battle and a lost one look the same until you open them.
3. **The battle detail never tells the reader whether they won.** It prints « Résultat : Attaquant » or « Défenseur », so the reader must remember which side they were on. The order is route, players, side name, strategies, terrain, modifiers, loot, own losses, the round table of raw attack and life pools, wreckage, and the outcome flags last (« Occupation réussie », « Butin prélevé », « Retraite de l'attaquant »). The enemy's troop losses are in the metadata but never shown: only destroyed defenses are. Own survivors are not shown either. The target city has no name, only coordinates. A defender never learns how much was looted: their report's `resources` is zero for every battle except a horde's (`create-battle.ts`, line 197).
4. **The other kinds are uneven.**
   - The `exploration`, `base`, `rebase` and `transport` details are the generic branch: « Source : » and « Destination : » set as section headings, then « Troupes » as raw « code count » lines.
   - The labels « Base » and « Rebase » are internal words.
   - A spy report shows « Succès — rapport de niveau 3 » and « Jet 0.42 / chance 65 % » (dot decimals) before the intel.
   - A spy detail never offers to attack the target.
   - Six files each draw their own troop list: with or without art, with or without « × », sometimes as an `EntityLink`, sometimes as plain text.

**What changes.**

1. **Unread first.** The list endpoint sorts unread reports before read ones. The inbox shows them under a « Non lus » heading, above « Déjà lus », on every way in. The read filter moves to the URL. A report opened from the list keeps its place until the list refreshes. The Dock entry opens Courrier when only letters are unread.
2. **List rows say how it ended.** Battle and spy rows add a word to the type: « Bataille · Victoire », « Espionnage · Échec ». The server computes it with one core rule that the web detail reuses.
3. **One detail layout for every report.** The detail shows, in this order:
   - a **Headline**: one French sentence that says what happened and how it ended for the reader (« Victoire à Bourg-Sud : 120 ennemis éliminés, 14 pertes »);
   - the **Key facts**: two to six labelled lines;
   - **next-step links**, when there is something to do;
   - then the **details**, with the round table folded.

   Each kind has its own headline formula and facts, in §3.
4. **Three small server additions.** The battle read model gains `target_name` and `own_survivors`, both read from rows the query already loads. The defender's battle report records the loot taken from them. There is no migration and no new endpoint.

**Depends on**:
- [`012`](../012-communication-reports/spec.md) (reports);
- [`024`](../024-player-combat-pvp/spec.md) (battle reports);
- [`030`](../030-intelligence/spec.md) (spy reports);
- [`057`](../057-game-shell/spec.md) (Main panel, Detail panel, Dock, radio);
- [`067`](../067-ui-consistency/spec.md) (shared components and guards);
- [`072`](../072-performance-and-quality/spec.md) (landing bundle budget).

It reads the report kinds of [`033`](../033-alliances/spec.md), [`035`](../035-faction-exchange/spec.md), [`048`](../048-battle-wreckage/spec.md), [`049`](../049-exploration-sites-events/spec.md), [`050`](../050-relics/spec.md), [`053`](../053-world-events/spec.md), [`056`](../056-guilds/spec.md), [`060`](../060-terraforming/spec.md), [`061`](../061-resource-routes/spec.md), [`064`](../064-fog-and-reconnaissance/spec.md), [`065`](../065-territory/spec.md), [`068`](../068-halt-and-interception/spec.md) and [`070`](../070-occupation/spec.md).

## Decisions (locked)

| Topic | Decision |
| --- | --- |
| How the inbox shows unread reports | **An order, not a filter.** « Tous » (the default) lists unread reports first, newest first, then read ones, newest first. A heading names each group. A report the player opens never disappears from under them, and the inbox is never an empty « Aucun rapport non lu. » page. The « Non lus » and « Lus » filters stay. |
| Auto-open | **No.** Entering the inbox does not open the newest unread report: opening a report marks it read, and that should stay the player's choice. Radio messages and « Voir le rapport » links already open their report. |
| Opening a report | It is marked read as today. The list caches are **patched in place** (`was_read: true`) instead of refetched, so the row keeps its place and turns « read » in style. It moves to « Déjà lus » at the next list fetch: a new report, a page or filter change, or coming back to the screen. |
| Filter in the URL | `filter=unread` or `filter=read` on `/inbox/report`; absent means « Tous ». Opening a report keeps it (`useDetail` merges search params). Links without it land on « Tous », unread first. |
| Dock « Rapports et courrier » | Opens `/inbox/mail` when no report is unread and at least one letter is. Otherwise it opens `/inbox/report`. |
| Outcome word in the list | Computed by the server for `battle` and `spy` rows only, by one core rule (`core/communication/report/outcome.ts`). The web detail calls the same rule. The other kinds need no server help: their label already says it, or they have no win or loss. |
| French copy | **Only on the web.** The server returns codes and numbers, never sentences. Headlines are built in `modules/communication/report/`. |
| Enemy side of a battle | **Losses only.** The reader sees what the enemy lost, unit by unit. They never see what the enemy engaged or kept, so a one-unit attack still cannot read a garrison (that is the spy's job, 030). |
| Own side of a battle | Engaged, lost and survivors. Engaged is survivors plus losses, and survivors come from the battle's final stacks. |
| Loot seen by the defender | From this slice on, the defender's report `resources` holds what was taken from them, as hordes already do. Older defender reports with `loot_applied` show « montant non enregistré ». |
| Type labels | « Base » → « Arrivée de troupes »; « Rebase » → « Installation impossible »; « Rapport d'expédition » → « Expédition »; « Interception » → « Interception manquée » (the report is only written on a miss); « Espion repéré » → « Espion ennemi repoussé ». The other labels stay. |
| Round table | Folded in a native `<details>` « Déroulé du combat (N tours) », closed by default. |
| « Marquer comme non lu » | A small action at the end of every detail. It uses the existing `PUT /communication/report/mark` with `was_read: false` and closes the Detail panel, which would otherwise mark the report read again. |

## Vocabulary (to add to `CONTEXT.md` on implementation)

| Term | Meaning | Avoid |
| --- | --- | --- |
| **Report** (FR « rapport ») | A dated notice the game writes into one Player's inbox about something that happened to them: a battle, an arrival, a spy mission, a world event… It has one Report type and is read or unread. Read reports are deleted after 30 days. | notification, message, log, letter (a Letter is 032's mail) |
| **Report type** (FR « type de rapport ») | The kind of a Report (`ReportType`: `battle`, `spy`, `exploration`…). The list shows it by its French label. | category, kind (in UI copy) |
| **Headline** (FR « titre du rapport ») | The one French sentence at the top of a Report detail. It says what happened, where, and how it ended for the reader. It is built on the web from the report's data. | title (the panel title is « Rapport »), summary, subject |
| **Key facts** (FR « l'essentiel ») | The two to six labelled lines under the Headline, such as « Vos troupes », « Butin » or « Cible ». Everything else is in the details. | stats, summary, highlights |
| **Report outcome** (`ReportOutcome`) | How a battle or spy mission ended for the reader: `victory`, `defeat`, `draw` (battle) or `success`, `failure`, `cancelled` (spy). It is computed by one core rule and shown as a word in the list (« Victoire », « Échec »). | result (the winner side is `winner`), status |
| **Unread first** (FR « non lus d'abord ») | The inbox order: unread Reports newest first, then read ones newest first, each group under its heading. | unread filter (« Non lus » is a separate filter), priority inbox |

## 1. Unread first

### 1.1 Order

`GET /communication/report` sorts by `was_read ASC, recorded_at DESC, id DESC` for every filter. Under `was_read=false` or `was_read=true` this is the old order. Page size stays 10.

The query keeps using `report_player_recorded_idx` and sorts one player's rows. Read rows are deleted after 30 days, so that is a few hundred at most. No index is added. If a production `EXPLAIN` on the largest inbox shows a sort over more than 5,000 rows, add `report (player_id, was_read, recorded_at DESC)` in a migration (see « Numbers to confirm »).

### 1.2 The inbox screen

| Element | Behaviour |
| --- | --- |
| Filters | « Tous » (default), « Non lus », « Lus », as today. The choice is the `filter` search param (`unread`, `read`, absent). Changing it resets the page to 1. |
| Group headings | Under « Tous », a heading « Non lus (N) » sits before the first unread row of the page. N is the unread count (`GET /communication/report/unread/count`), not the rows on the page. A heading « Déjà lus » sits before the first read row of the page. A page that holds only one group shows only that heading. Under « Non lus » or « Lus » there are no headings. |
| Rows | Unread rows keep the amber glow and « · non lu » in words. The row eyebrow is the type label, then the outcome word when there is one (§2), then the date (`GameTime`). The second line names known places: `LocationLabel` for origin and destination (own city name, « Avant-poste », allied « [TAG] Nom », else the bare coordinates link). |
| Opening a report | `useGetReport` marks it read as today. Instead of invalidating `[ 'reports' ]`, it patches every cached list page in place (`setQueriesData` on `[ 'reports', … ]`: the row's `was_read` becomes `true`). It invalidates only `reportKeys.unreadCount`. The row keeps its place, drawn as read. |
| List refresh | Unchanged triggers: the WebSocket listeners that invalidate `[ 'reports' ]` (new report), a page or filter change, the screen mounting again (default `staleTime` 0). Rows read since the last fetch then move to « Déjà lus ». |
| « Tout marquer comme lu » | Unchanged: it shows while unread > 0 and refetches the lists, so the « Non lus » heading goes away. |
| « Marquer comme non lu » | A ghost button at the end of every detail. It calls `PUT /communication/report/mark` (`was_read: false`), closes the Detail panel (`useDetail().close()`) and invalidates `[ 'reports' ]`. The report comes back under « Non lus ». |
| Empty states | « Aucun rapport. », « Aucun rapport non lu. », « Aucun rapport lu. »: unchanged. |

### 1.3 Ways in

Every way in already lands on `/inbox/report` with no filter, so §1.1 shows unread first without changing the links. Only the Dock changes.

| Way in | Today | After |
| --- | --- | --- |
| Dock « Rapports et courrier » (`ui/shell/dock.tsx`, `dockEntryPath`) | `/inbox/report` | `/inbox/mail` when `unreadReports === 0 && unreadMail > 0`, else `/inbox/report`. The badge is unchanged (reports + letters). |
| `InboxTabs` « Rapports (N) » | `/inbox/report` | Unchanged (no filter: unread first). |
| Radio « Voir le rapport » / « Lire »: battle, first contact, passage, stationing, interception, occupation, route, terraform, map (`*/ws-listener.ts`) | `/inbox/report?detail=report:<id>` | Unchanged: the report opens and the list behind it is unread first. |
| « Voir le rapport »: map targets and cell drawer, expedition dialog, world event waves, relic theft (`?report_id=`, redirected by `routes/inbox/report.tsx`) | `detail=report:<id>` | Unchanged. |
| `/_shared/report`, operator console link, admin session redirect | `/inbox/report` | Unchanged. |

## 2. Report outcome (server and web)

`core/communication/report/outcome.ts`. Its imports are relative, because the web imports it through `@server-core/...`.

```ts
export type ReportOutcome = 'victory' | 'defeat' | 'draw' | 'success' | 'failure' | 'cancelled'

/** A `reinforcement` perspective fought on the defender side (033). */
export const battleOutcome = ({ perspective, winner }): 'victory' | 'defeat' | 'draw' =>
  winner === 'draw' ? 'draw' : winner === (perspective === 'reinforcement' ? 'defender' : perspective) ? 'victory' : 'defeat'

export const spyOutcome = ({ success, aborted }): 'success' | 'failure' | 'cancelled' =>
  aborted ? 'cancelled' : success ? 'success' : 'failure'
```

- `battleResultKind` in `modules/communication/report/translations.ts` is replaced by `battleOutcome`. The battle radio (`communication/ws-listener.ts`) keeps its text.
- `report.list` LEFT JOINs `report_battle` (`perspective`, `winner`) and `report_spy` (`metadata_json->>'success'`, `metadata_json->>'aborted'`). The list query maps each row to `outcome`:
  - battle rows: `battleOutcome`;
  - `spy` rows: `spyOutcome`;
  - every other row, `spy_detected` included: `null`.
- List words:

  | Outcome | Word | Colour |
  | --- | --- | --- |
  | `victory` | « Victoire » | `text-terminal` |
  | `defeat` | « Défaite » | `text-danger` |
  | `draw` | « Indécis » | `text-amber` |
  | `success` | « Réussi » | `text-terminal` |
  | `failure` | « Échec » | `text-danger` |
  | `cancelled` | « Annulé » | `text-amber` |

  The word always carries the meaning: colour is never alone.

## 3. Report detail layout

### 3.1 The common layout

`modules/communication/report/layout.tsx` exports `ReportView`. Every kind renders through it, in this order:

| # | Block | Markup and rules |
| --- | --- | --- |
| 1 | Eyebrow | `<p>`: type label · date (`GameTime` in a `<time>`). |
| 2 | Headline | `<h1>`, the one sentence of §3.3–§3.5. It never contains a `ResourceList`. It may contain a `CoordinatesLink` or a `PlayerLink`. Tone colour: success `text-terminal`, failure and alert `text-danger`, neutral `text-amber`. The words carry the meaning, so colour is never alone. |
| 3 | Key facts | `<dl aria-label="L'essentiel">` of `<dt>` / `<dd>` pairs, at most 6, each shown only when it applies. Values use the shared components: `ResourceList`, `CoordinatesLink`, `LocationLabel`, `PlayerLink`, `EntityLink`, `GameTime`, `formatInteger`, `formatDuration`. |
| 4 | Next steps | Optional row of links styled as ghost buttons (`Button` look), only toward existing screens (§3.6). |
| 5 | Details | `<h2>` « Détails », then the kind's remaining content. Long or technical parts sit in a native `<details>`. |
| 6 | Footer | « Marquer comme non lu » (§1.2). |

- **Shared pieces** in the same folder:
  - `ReportTroopList` (thumb, `EntityLink` for the viewer's own units, the plain name for foreign ones, « × N » with `formatInteger`). It replaces the six hand-built troop lists in `details.tsx`, `spy-details.tsx`, `wreckage.tsx` and `expedition-details.tsx`.
  - `placePhrase(place)` returns:
    - « à Bourg-Sud » for a named city;
    - « à [TAG] Bourg-Sud » for an allied city;
    - « à l'avant-poste » + coordinates link for an outpost;
    - « en » + coordinates link otherwise.
  - `ReportPlace` gives the matching facts value: name and coordinates link.

  `ReportPlace` looks names up in this order:
  1. a name in the report (battle `target_name`, spy `target.name`, occupation `location.name`, trade cities);
  2. `useLocationDirectory()` (own cities and outposts, allied cities);
  3. coordinates only.
- **Plurals.** One helper `plural(n, one, many)` with `formatInteger`: « 1 perte », « 14 pertes », « aucune perte » for 0, where the table says so.
- **Builders.** Each kind is a builder `(report, context) => { headline, tone, facts, actions, details }` in `report/views/<kind>.tsx`. `ReportDetails` picks the builder by type and falls back to the generic one. Builders are pure apart from the directory and viewer id passed in `context`, so tests drive them with tables.

### 3.2 Battle (`battle`: 024, 033, 048, 050, 053, 068, 070)

**Numbers the web derives:**
- `E`, enemy units fallen: the sum of the opposite side's casualty lines. That is `casualties_defender` for the attacker, `casualties_attacker` for the defender and the reinforcement. Troops, defenses and militia all count.
- `L`, own units lost:
  - attacker: the sum of `casualties_attacker`;
  - defender: the sum of the `casualties_defender` lines without a `player_id` (troops, defenses, militia);
  - reinforcement: the sum of `report.troops`.
- `S`, own survivors: the sum of `own_survivors` (§4). Engaged = `S + L`. When `own_survivors` is absent, engaged and survivors are not shown.

**Headline**: `{Verdict} {lieu} : {bilan}`.

The bilan is « {E} ennemi(s) éliminé(s), {L} perte(s) ». Zero reads « aucun ennemi éliminé » and « aucune perte ». When both are 0, the bilan is « aucun combat ».

On a draw the bilan is always « l'attaquant se replie », and the reader's side does not change it.

`{lieu}`:
- for a city or outpost target (`attack`, `revolt`, `liberation`): `placePhrase` of the target;
- for `interception` and `ambush`: « en » + coordinates link of `report.destination`.

Verdicts (`battleOutcome` × context × perspective):

| Context | Perspective | Victory | Defeat | Draw |
| --- | --- | --- | --- | --- |
| `attack` (or absent) | attacker | « Victoire » | « Défaite » | « Combat indécis » |
| `attack` | defender | « Attaque repoussée » | « Défense percée » | « Combat indécis » |
| `attack` | reinforcement | « Attaque repoussée avec vos renforts » | « Vos renforts ont été battus » | « Combat indécis » |
| horde (`outcome.world_event`) | defender, reinforcement | « Vague {k}/{n} repoussée » | « Vague {k}/{n} : la horde a percé » | « Vague {k}/{n} contenue » |
| `interception` | attacker (post side) | « Interception réussie » | « Interception repoussée » | « Combat indécis » |
| `interception` | defender (movement side) | « Vos troupes ont forcé le passage » | « Vos troupes ont été interceptées » | « Combat indécis » |
| `ambush` | attacker | « Embuscade réussie » | « Embuscade repoussée » | « Combat indécis » |
| `ambush` | defender | « Vos troupes ont forcé le passage » | « Vos troupes sont tombées dans une embuscade » | « Combat indécis » |
| `revolt` | attacker (Owner) | « Révolte victorieuse » | « Révolte écrasée » | « Révolte indécise » |
| `revolt` | defender (Occupier) | « Révolte écrasée » | « Votre garnison a été chassée » | « Révolte indécise » |
| `liberation` | attacker | « Libération réussie » | « Libération repoussée » | « Combat indécis » |
| `liberation` | defender (Occupier) | « Libération repoussée » | « Votre garnison a été chassée » | « Combat indécis » |

Examples:
- « Victoire à Bourg-Sud : 120 ennemis éliminés, 14 pertes »
- « Défense percée à l'avant-poste (12, 40) : 3 ennemis éliminés, 46 pertes »
- « Vague 2/5 repoussée à Bourg-Sud : 80 ennemis éliminés, aucune perte »

When the reader's side was wiped out in an encounter (`encounter.movement_continued === false`, defender perspective), « et anéanties » follows « interceptées » or « embuscade ». Example: « Vos troupes ont été interceptées et anéanties en (30, 8) : 2 ennemis éliminés, 25 pertes ».

Tone: victory → success, defeat → failure, draw → neutral. A defender's defeat is alert.

**Key facts**, in this order, each when it applies:

| Fact | Value |
| --- | --- |
| « Adversaire » | The other side's `PlayerLink` (`battle_players`) and faction name. Horde: « La horde — {outcome.world_event.label} ». Reinforcement: « {attaquant} contre {hôte} ». |
| « Vos troupes » | Attacker: « {engagés} engagées · {L} perdues · {S} survivantes ». Defender: « {engagés} en défense · {L} perdues · {S} restantes ». Reinforcement: « {engagés} en renfort · {L} perdues · {S} restantes ». Without `own_survivors`: « {L} perdues ». |
| « Pertes ennemies » | « {E} unités », the per-unit list in the details. |
| « Butin » (attacker) / « Ressources pillées » (defender) | `ResourceList` of `report.resources` when not empty. A defender report with `outcome.loot_applied` and empty resources (written before this slice): « montant non enregistré ». Defender: « Protégé par l'abri » + `ResourceList` of `sheltered` follows on the same line when not empty. |
| « Occupation » | The first applicable line, in this order: « Occupation commencée : la garnison tient le lieu », then « Fin de l'occupation : {raison} », then « Lieu en répit : l'attaque s'est faite en pillage », then « Résistance après la bataille : {n} ». The others are listed in the details (today's `battleOccupationLines`). |
| « Relique » | Per line: « {nom} : volée » / « évacuée » / « perdue dans les ruines » (risk and roll in the details). |
| « Mouvement » | Encounters: today's `encounterLine` (« Elles poursuivent leur route (retard 5 min) », « Les troupes rencontrées ont été anéanties »). |
| « Épaves » | When the reader's side hauled some: « Récupéré : » + `ResourceList`. Else when some are left on the cell: « Restent sur la case : » + `ResourceList`. |

**Details**, in order:
1. « Vos pertes »: `ReportTroopList`, then destroyed own defenses and fallen militia for the defender.
2. « Pertes ennemies »: `ReportTroopList` of the enemy's troop lines, plus destroyed defenses: « Défenses ennemies détruites », or « Défenses alliées détruites » for a reinforcement.
3. « Conditions »:
   - « Stratégies — attaquant : … ; défenseur : … »;
   - terrain (`formatBattleTerrain`);
   - modifiers (`formatCombatModifiers`);
   - regrowth, Confederation and militia lines.
4. `<details>` « Déroulé du combat ({rounds_played} tours) »: today's round table with the same columns.
5. The 048 « Épaves » section (`BattleWreckageSection`) and the relic lines with risk and roll.

### 3.3 Movement arrivals

The headline is shown first; the key facts follow it, separated by « · ».

| Type (label) | Headline | Tone | Key facts |
| --- | --- | --- | --- |
| `exploration` (« Exploration ») | « Exploration de {coords} : {n} cases cartographiées », or « Exploration de {coords} : rien de neuf » when `map.cells_revealed` is 0. A report without `map`: « Exploration de {coords} terminée ». | neutral | « Sites repérés » (n, list in details) · « Premiers contacts » (n) · « Épaves découvertes » (`ResourceList`) · « Éclaireurs » « restent sur place en reconnaissance » / « reprennent la route du retour » |
| `base` (« Arrivée de troupes ») | « Troupes arrivées {lieu} » (`placePhrase` of the destination) | neutral | « Troupes » « {n} unités » (list in details) · « Ressources apportées » (`ResourceList`, when not empty) · « Départ » `ReportPlace` of the origin |
| `rebase` (« Installation impossible ») | « Installation impossible en {coords} : limite d'avant-postes atteinte », or « Installation impossible en {coords} : la case appartient au territoire de {[TAG] Joueur} » (`territory_claimed`; « d'un autre joueur » without a claimant) | failure | « Troupes » « {n} unités en route vers » `ReportPlace` of the origin |
| `transport` (« Transport ») | « Livraison {lieu} : ressources déposées », or « Livraison {lieu} : entrepôts pleins, une partie repart » when `remaining_resources` is not empty | success / neutral | « Déposé » `ResourceList` · « Renvoyé » `ResourceList` (when not empty) · « Transporteurs » « {n} unités » |
| `collect` (« Récupération ») | « Récupération en {coords} : épaves rapportées », or « Récupération en {coords} : rien à récupérer » | success / neutral | « Récupéré » · « Reste sur place » · « Capacité » (today's `collectReportLines`) |
| `reinforcement` (« Renforts alliés ») | « {PlayerLink} a stationné {n} unités {lieu} » | neutral | « Troupes » (list in details) · « Rappel » « seul leur propriétaire peut les rappeler » |
| `delivery` (« Livraison alliée ») | « Livraison de {PlayerLink} reçue {lieu} » (« d'un allié » without metadata) | success | « Reçu » `ResourceList` (« rien » when empty) · « Route » « « {route_name} » » |
| `interception` (« Interception manquée ») | « Interception manquée en {coords} : {raison} ». The reasons are « cible perdue », « trop tard », « case occupée », « la cible n'est jamais venue ». | failure | « Cible » « troupes de {nom} » · « Vos troupes » « rentrent » (`cell_taken`) / « tiennent la case de rencontre, en halte ». The long reason sentence (`InterceptionOutcomeLabels`) goes in the details. |

### 3.4 Intelligence, territory, occupation

| Type (label) | Headline | Tone | Key facts |
| --- | --- | --- | --- |
| `spy` (« Espionnage »), success | « Espionnage réussi {lieu} : {n} unités sur place », with « … : renseignements obtenus » when troops are not in the intel. `{lieu}` comes from `placePhrase` of the target: a city name, « à l'avant-poste », or « sur les troupes en {coords} » for a field stack. | success | « Cible » (`SpyTargetLabel`) · « Renseignement » lists what the tier revealed: « troupes », « défenses et stratégie », « stock », « bâtiments et technologies » / « type d'avant-poste » · « Défenses » « {n} » · « Stock » `ResourceList` · « Éclaireurs perdus » (when > 0) |
| `spy`, failure | « Espionnage échoué {lieu} : {n} éclaireur(s) perdu(s) » | failure | « Cible » · « Chance de réussite » « {p} % » |
| `spy`, aborted | « Espionnage annulé : plus de cible en {coords}, vos éclaireurs rentrent » | neutral | none |
| `spy_detected` (« Espion ennemi repoussé ») | « Espion repoussé {lieu} : {n} éclaireur(s) de {PlayerLink} détruit(s) » | success | « Espion » `PlayerLink` and faction · « Lieu visé » `SpyTargetLabel` |
| `contact` (« Premier contact ») | « Premier contact : {PlayerLink} ({faction}) » | neutral | « Repéré » « une ville » / « un avant-poste » « en » coordinates link · « Vous n'êtes plus seuls sur ces terres. » as the last line of the details |
| `territory_passage` (« Passage sur votre territoire ») | « {PlayerLink} a traversé votre territoire », with « ({n} passages) » when n > 1 | alert | « Faction » · « Dernier passage » (time and action of the last entry). The list with « Voir sur la carte » goes in the details. |
| `territory_post` (« Troupes sur votre territoire ») | « Des troupes de {PlayerLink} stationnent sur votre territoire », with « ({n} postes) » when n > 1 | alert | « Faction » · « Dernier poste » (time and coordinates link). The list goes in the details. |
| `occupation` (« Occupation »), `started` | Occupier: « Vous occupez {nom du lieu} ». Owner: « {Occupant} occupe {nom du lieu} ». | success / alert | « Lieu » `ReportPlace` · « Début » `GameTime` · « Propriétaire » / « Occupant » |
| `occupation`, `ended` | Occupier: « Fin de votre occupation {lieu} : {raison} ». Owner: « {Nom du lieu} est libre : {raison} ». The reason is `OCCUPATION_END_LABELS`, lower case. | neutral / success | « Durée » `formatDuration` · « Tribut rapatrié » · « Tribut rendu » `ResourceList` · « Répit » « aucune occupation pendant 24 h » (not for `replaced`) |
| `occupation`, `policy` | « Politique de tribut {lieu} : {ancienne} → {nouvelle} » | neutral | « Lieu » · « Occupant » |
| `occupation_sabotage` (« Sabotage ») | « Sabotage {lieu} : {n} unité(s) de la garnison perdue(s) », or « Sabotage {lieu} : aucune perte » | failure for the Occupier, success for the Owner, neutral when there are no losses | « Résistance » « {de} → {à} ({tendance}) » · « Période » `GameTime` → `GameTime` |

- **Spy roll.** It moves to the details as « Tirage {r} % · chance {p} % » (percentages, like relic theft), replacing « Jet 0.42 / chance 65 % ».
- **Spy intel.** The sections stay as today, under « Détails ».
- **Viewer role in occupation reports.** The web compares `owner_player_id` with the viewer's id from the onboarding answer the shell already caches (`useOnboarding().data?.player.id`). When the id is unknown, the headline is the neutral « Occupation {lieu} », « Fin d'occupation {lieu} » or « Sabotage {lieu} ».
- **`{nom du lieu}`.** It is the location name, or « L'avant-poste » + coordinates link (« l'avant-poste » inside a sentence).

### 3.5 Economy, exploration, world

| Type (label) | Headline | Tone | Key facts |
| --- | --- | --- | --- |
| `trade` (« Bourse ») | « Bourse : vente de {lots} lot(s) de {ressource} conclue », or « Bourse : achat de … conclu » | success | « Prix » `ExchangePrice` · « Partenaire » name and city · « Vous envoyez » `ResourceList`, arrival `GameTime` · « Vous recevez » `ResourceList`, arrival `GameTime` · « Rendu » `ResourceAmount` water (when > 0) |
| `caravan` (« Caravane marchande ») | « Caravane : {n} lot(s) de {ressource} vendu(s) », or « Caravane : rien vendu » | success / neutral | « Prix » « {price} » water per lot · « Gain » `ResourceAmount` water · « Invendus » « {n} lots repartent » |
| `expedition` (« Expédition ») | « Expédition — {site.name} : {résumé} », or « Trouvaille en {coords} : {résumé} » without a site. `{résumé}` is the first that applies: « relique exhumée » (`claimed`) · « relique trouvée, impossible à porter » (`blocked`) · « {n} fragment(s) trouvé(s) » · « butin rapporté » (`report.resources` not empty) · « {n} recrue(s) » · « vos troupes ont été repoussées » (skirmish lost) · « {n} perte(s) » · « rien trouvé ». | success when something was gained, failure when the skirmish was lost or every unit died, neutral otherwise | « Choix » label and stance (« par défaut » on a timeout) · « Rapporté » · « Laissé sur place » · « Pertes » (n) · « Nouvelle piste » site and coordinates link. The event text, the authored outcome text, the fragments, the skirmish table (folded) and the map block go in the details. |
| `relic` (« Relique ») | The first sentence of today's `relicReportLines`, such as « {Relique} a été exhumée et rapportée à Bourg-Sud. » | success for gains, failure for `stolen` (victim) and `dispersed`, neutral otherwise | « Exemplaire » « {i}/3 ». The following sentences, risk and roll go in the details. The picture (`EntityHero`) moves under the key facts. |
| `world_event`, `horde` (« Événement ») | « Nuit des cendres terminée : {tenues} vague(s) tenue(s) sur {total} » | success when none was lost, failure when none was held, neutral otherwise | « Score personnel » with rank and alliance rank · « Sur le serveur » « {ratio} des hordes repoussées, palier {palier} » · « Récompenses » `ResourceList` per reward |
| `world_event`, `environment` | Static: « {Nom} sur vos emplacements jusqu'à {GameTime ends_at} ». Drifting: « {Une tempête radioactive / Une brume / Une pluie fertile / Un vent porteur} passera sur {n} de vos emplacements », « Une éclaircie passera au-dessus de {n} de vos emplacements » (Embellies since slice 076). | alert; success for an Embellie (076) | « Fin prévue » `GameTime`. Locations and windows go in the details. |
| `world_event`, `clearing` (slice 076) | « Ensemencement : une trouée s'ouvre sur {Ville / l'avant-poste (x, y)} jusqu'à {GameTime ends_at} » | success | « Ensemencé par » the ally's name · « Emplacement » `ReportPlace` · « Nuage » event name · « Rayon » « {n} case(s) » · « Fenêtre » « de 14:20 à 16:40 ». The 076 sentence goes in the details. Next step « Voir les événements ». |
| `world_event`, `story` | « Chroniques — {title} » | neutral | none. The body shows openly under « Détails », not folded. |
| `guild` (« Guilde ») | The first sentence of today's `guildReportLines` | success for `delivered`, failure for `failed`, `expired` and `reopened`, neutral otherwise | « Guilde » name · « Récompense » / « Remboursé » · « Pénalité » |
| `terraform` (« Terraformation ») | « Chantier terminé {lieu} : {ressource} {+gain} », or « Travaux interrompus {lieu} » | success / failure | « Chantier » (`terraformRunLabel`) · « Coefficient » « {avant} → {après} » · « Raison » |
| `upkeep`, `low_reserves` (« Entretien », slice 077) | « Vivres : vos réserves de champignons tiendront encore {n} h » | alert | « Entretien » · « Production » · « Déficit » (mushroom per hour) · « Réserves » « encore {n} h ». Next steps « Démobiliser des unités » (troop page) and « Acheter des champignons » (exchange). The levers go in the details. |
| `upkeep`, `shortage` | « Pénurie de vivres : l'entretien de l'armée n'est plus payé en entier » | failure | The same figures · « Premières désertions » `GameTime`. Same next steps. |
| `upkeep`, `desertion` | « Désertions : {n} unité(s) a/ont quitté vos rangs faute de vivres » | failure while the Shortage lasts, neutral for the last summary | « Unités parties » · « Période » · « Entretien couvert » per hour · « Prévision ». The units lost per place (`ReportTroopList`) go in the details. |
| `upkeep`, `restored` | « Ravitaillement rétabli : vos troupes sont de nouveau nourries » | success | « Durée de la pénurie » · « Unités désertées ». Next step « Voir l'entretien de l'armée ». |

### 3.6 Next steps

The next steps only use destinations that exist today. The send wizard is `movementSendPath(actingOrigin)` with `search { action, x, y }`, as the 048 « Récupérer » link does. Without an acting location, a link is not drawn.

| Report | Links |
| --- | --- |
| `battle`, attacker, target city or outpost, context `attack` | « Espionner » (`action: 'spy'`) · « Attaquer à nouveau » (`action: 'attack'`) |
| `battle`, defender, own city (in the directory), defeat | « Renforcer la défense » → `/city/{id}/base/defense` |
| `battle`, wreckage left on the cell | « Récupérer les épaves » (today's `CollectLink`) |
| `battle`, attacker, `wreckage.return_movement_id` | « Suivre le retour » → the movement detail |
| `spy`, success | « Attaquer cette cible » (`attack`) · « Espionner à nouveau » (`spy`) |
| `spy`, failure | « Espionner à nouveau » |
| `collect`, something left | « Récupérer le reste » (`collect`) |
| `world_event`, horde with rewards | « Récupérer dans Objectifs » → `/objectives` · « Voir les événements » → `/events` |
| `world_event`, other | « Voir les événements » |
| `guild` | « Voir les guildes » |
| `relic` | « Voir le rapport de bataille » (theft) · « Voir dans le Journal » |
| `expedition` with fragments | « Voir dans le Journal » |
| `territory_passage`, `territory_post` | « Voir sur la carte » stays on each line in the details |

### 3.7 Accessibility, guards and bundle

- **Headings.** One `<h1>` per detail (the Headline), `<h2>` for « Détails » and its sections, `<h3>` inside. The list group headings sit one level under the panel's title.
- **Facts and folding.** Facts are a `<dl>`. Folded parts use native `<details>` / `<summary>`, which work with the keyboard and expose their open state.
- **Colour.** Tone colours are only `text-terminal`, `text-danger` and `text-amber`: solid tokens covered by `palette-contrast.test.ts`, with no translucent text (`a11y-guard.test.ts`). The words always carry the outcome.
- **Shared formats.** Coordinates use `CoordinatesLink`, numbers `formatInteger`, durations `formatDuration`, dates `GameTime`, amounts `ResourceList` / `ResourceAmount`. No hand-built coordinates or resource words: `consistency-guard.test.ts` stays green without new allow-list entries.
- **`a11y.test.tsx`.** It renders the new list (with group headings) and a battle detail through `ReportView`. axe passes.
- **Bundle.** The layout, the builders and the troop list live under `modules/communication/report/`, loaded by the lazy `/inbox/report` route. The entry chunk only gains `core/communication/report/outcome.ts`, a few lines that replace `battleResultKind`, and the Dock's one-line path rule. The landing page stays under the 200 kB gzip budget (`yarn workspace @eoneom/web budget`).

## 4. Server read models

| Read model | Change | Source |
| --- | --- | --- |
| `CommunicationListReportDataResponse.reports[]` (`core/communication/report/view.ts`: `ReportListItemView`, re-exported by the API client) | `+ outcome: ReportOutcome \| null` | `report.list` LEFT JOINs `report_battle` and `report_spy`, mapped with §2's rule |
| `ReportBattleMetadata` (detail only) | `+ target_name: string \| null`: the target city's current name for `target_kind = city`, `null` for outposts, fields, movements and a city that no longer exists | `repository.city` by `target_id`, in `CommunicationGetReportQuery`'s battle branch |
| `ReportBattleMetadata` (detail only) | `+ own_survivors: BattleCasualtyLine[] \| null`: the reader's own stacks at the battle end | `state_json` of the battle, already loaded by `withCombatModifiers`. Attacker: `attacker_stacks` without `player_id` or with the attacker's. Defender: `defender_stacks` without `player_id` or with the defender's (troops, defenses, militia). Reinforcement: `defender_stacks` with the reader's `player_id`. `null` when the state has no stacks. |
| Defender battle report row (`createBattleReports`) | `resources` = `outcome.loot_applied ? loot : nothing` for **every** battle; it was hordes only | `create-battle.ts` |

- The enemy's stacks are never sent beyond today's casualty lines.
- No endpoint is added. `PUT /communication/report/mark` already accepts `was_read: false`.
- The server writes no French: headlines and words are web code.

## HTTP and API client

- `GET /communication/report`:
  - the response items gain `outcome`;
  - the order becomes unread first (§1.1);
  - the parameters are unchanged.
- `GET /communication/report/:report_id`: `battle` gains `target_name` and `own_survivors`.
- API client:
  - `ReportOutcome` is re-exported from `@server-core/communication/report/outcome`;
  - `list.ts` and `types/report-battle.ts` are updated.

## Web UI

| Place | Change |
| --- | --- |
| `modules/communication/page.tsx` | Filter from the `filter` search param; passes the unread count for the group heading. |
| `routes/inbox/report.tsx` | `validateSearch` adds `filter` (`unread`, `read`, else `undefined`), keeps the `report_id` redirect and preserves `filter` through it. |
| `modules/communication/report/list.tsx` | Group headings « Non lus (N) » / « Déjà lus »; outcome word; `LocationLabel` for known places. |
| `modules/communication/report/hooks.ts` | `useGetReport` patches the list caches in place and invalidates only the unread count; new `useMarkReportUnread`. |
| `modules/communication/report/layout.tsx` (new) | `ReportView`, `ReportTroopList`, `placePhrase`, `ReportPlace`, `plural`. |
| `modules/communication/report/views/*.tsx` (new) | One builder per kind (§3.2–§3.5); `details.tsx` becomes the dispatcher. |
| `spy-details.tsx`, `expedition-details.tsx`, `world-event-details.tsx`, `guild-details.tsx`, `relic-details.tsx`, `occupation-details.tsx`, `interception-details.tsx`, `map-details.tsx`, `wreckage.tsx`, `territory/report-details.tsx`, `territory/post-report-details.tsx`, `terraform/report-details.tsx` | Their bodies become the « Détails » part of their builder. Their line helpers are kept and reused for facts. `ExpeditionOutcome` stays shared with the expedition dialog. |
| `modules/communication/report/translations.ts` | Label renames (Decisions); `battleResultKind` removed in favour of the core rule; spy roll as percentages. |
| `ui/shell/dock.tsx` | « Rapports et courrier » path rule (§1.3). |
| `modules/communication/ws-listener.ts` | Reads `battleOutcome` from core; text unchanged. |

## Constants

| Constant | Value |
| --- | --- |
| `COMMUNICATION_LIST_REPORT_PAGE_SIZE` | 10 (unchanged) |
| Key facts per detail | at most 6 |
| Round table | folded by default |
| Index threshold (§1.1) | add `report (player_id, was_read, recorded_at DESC)` only if one inbox sorts more than 5,000 rows |

## Persistence and migration

- **No migration.** Nothing is stored that was not before. The defender row's `resources` column already exists and already holds a horde's loot.
- **Existing reports.**
  - Every existing report renders with the new layout.
  - `target_name` and `own_survivors` are computed at read time from the `battle` row. Battles have been kept since migration 00025, and the detail query already requires the row. So old battle reports gain engaged and survivors too.
  - Old defender reports with loot show « Ressources pillées : montant non enregistré ».
  - Old reports without the 048, 055, 068 or 070 blocks simply lack those facts, as today.
- **In-flight work.** Battles finishing after the deploy write the defender's loot. Nothing else changes for movements, jobs or events.

## Testing

| Area | Cases |
| --- | --- |
| Core outcome | `battleOutcome` for attacker, defender and reinforcement × attacker, defender and draw. `spyOutcome` for success, failure and aborted. |
| List query and repository | Mixed read and unread fixture: unread first, each group newest first, across two pages. The `was_read` filters keep their old order. `outcome` per battle perspective and winner, per spy result, `null` for `spy_detected` and the other types. A battle report without `report_battle` gives `null`. |
| Get query | `target_name` for a city, `null` for outpost, field and movement targets and for a deleted city. `own_survivors` per perspective: attacker; defender with defenses and militia, without the reinforcement stacks; reinforcement keeps only its own `player_id`. `null` when the state has no stacks. |
| Battle report creation | Non-horde defender row holds the loot when `loot_applied`, zero otherwise; the attacker row is unchanged; the horde case is unchanged. |
| Headline builders (web, table-driven) | Every row of §3.2–§3.5 gives its exact French string, including plurals (1 / n / 0), the draw bilan, the horde wave verdicts, « et anéanties », the spy field target, occupation for owner, occupier and unknown viewer, every `{résumé}` branch of expeditions, and every caravan, trade and terraform branch. |
| Facts and actions (web) | Battle facts appear only when they apply. Without `own_survivors`, only losses show. An old defender report shows « montant non enregistré ». The send-wizard links carry `action`, `x` and `y`, and are absent without an acting location. « Renforcer la défense » only shows for an own city. |
| Layout (web) | One `h1`; `dl` labelled « L'essentiel »; « Détails » `h2`; the round table in a closed `<details>`; « Marquer comme non lu » calls mark with `false`, closes the detail and invalidates the lists. |
| List (web) | Group headings with the unread count; a page with one group shows one heading; the outcome word and colour; opening a report leaves the row in place, drawn as read, and the unread count refetches; a list refetch moves it; the `filter` param drives the filter and survives opening a report. |
| Dock (web) | Only letters unread → `/inbox/mail`; reports unread → `/inbox/report`; nothing unread → `/inbox/report`. |
| Guards | `consistency-guard`, `a11y-guard`, `a11y.test.tsx` (new list and a battle detail), `palette-contrast` green; the landing budget passes. |

## Out of scope

- **Headlines in the list.** A list row only gains the outcome word. A full headline per row would need each kind's metadata in the list response. That is a possible follow-up if the outcome word is not enough.
- **The Courrier inbox.** Letters keep their order and filters.
- **Radio message wording.** It is unchanged, as are reports that arrive without a radio message (`base`, `transport`, `exploration` arrivals).
- **A dedicated battle page or replay.** The strength estimate (« Favorable / Incertain / Risqué ») of the map intel (030) is not added to spy reports either.
- **New report types or new report data** beyond §4.

## Updates to other specs

| Spec | Change |
| --- | --- |
| [`012`](../012-communication-reports/spec.md) | New section « Readability (slice 075) »: unread-first order of `GET /communication/report` and `outcome` on list items; battle `target_name` and `own_survivors`; the defender row's `resources` holds the loot for every battle; the web detail layout (Headline, Key facts, next steps, details) and the renamed type labels. |
| [`024`](../024-player-combat-pvp/spec.md) | Payload table: defender `resources` = loot taken (075); the web branch now follows 075 §3.2 (own engaged, losses and survivors; enemy losses only). |
| [`030`](../030-intelligence/spec.md) | Spy report detail per 075 §3.4; roll shown as « Tirage r % · chance p % »; « Attaquer cette cible » and « Espionner à nouveau ». |
| [`053`](../053-world-events/spec.md) | The horde case of the defender's loot is now the general rule (075); world event report headlines per 075 §3.5. |
| [`057`](../057-game-shell/spec.md) | Dock: « Rapports et courrier » opens Courrier when only letters are unread (075 §1.3). |
| [`067`](../067-ui-consistency/spec.md) | Reports share one troop list (`ReportTroopList`) and one layout (`ReportView`); no guard change. |
| 076 (world events, being written) | If it adds or changes `world_event` report variants, each gets a headline, tone and key facts row in 075 §3.5's format. |

## Files (expected)

| Area | Paths |
| --- | --- |
| Core | `apps/server/src/core/communication/report/outcome.ts` (new, relative imports), `core/communication/report/view.ts` (new, `ReportListItemView`), `core/combat/type/report-battle-metadata.ts` |
| Server | `adapter/database/repository/report.ts` (`list`: order and joins), `app/port/repository/report.ts`, `app/query/communication/report/{list,get}.ts`, `app/command/communication/report/create-battle.ts`, `web/handler/communication/report/list.ts`, specs next to each |
| API client | `packages/api-client/src/endpoints/communication/report/list.ts`, `types/report-battle.ts`, `index.ts` (re-export `ReportOutcome`) |
| Web | `apps/web/src/routes/inbox/report.tsx`, `modules/communication/{page.tsx,ws-listener.ts}`, `modules/communication/report/{list,hooks,details,translations,layout}.tsx?`, `modules/communication/report/views/*.tsx`, the kind files listed under « Web UI », `ui/shell/dock.tsx`, tests next to each, `ui/a11y.test.tsx` |
| Docs | this spec, the « Updates to other specs », `CONTEXT.md` vocabulary, `specs/README.md` row |

## Numbers confirmed on review

The owner accepted all of them as written on 2026-12-09.

1. **Unread first is an order**, not a preselected « Non lus » filter. The alternative is to open on « Non lus » when there are unread reports and on « Tous » otherwise; it hides read reports and empties itself as the player reads.
2. **No auto-open** of the newest unread report when entering the inbox.
3. **Dock « Rapports et courrier » opens Courrier** when only letters are unread.
4. **Enemy side shows losses only**, never what the enemy engaged or kept.
5. **Defenders see the loot taken from them** from this slice on; older reports say « montant non enregistré ».
6. **Type label renames**: « Arrivée de troupes », « Installation impossible », « Expédition », « Interception manquée », « Espion ennemi repoussé ».
7. **Battle headline wording**: « {E} ennemis éliminés, {L} pertes ». Verdicts: « Attaque repoussée » / « Défense percée » for the defender, « Combat indécis » with « l'attaquant se replie » on a draw.
8. **Round table folded** by default; key facts capped at 6.
9. **« Marquer comme non lu »** at the end of every detail.
10. **No new index**, unless one production inbox sorts more than 5,000 rows (to measure with `prod-check` before shipping).

## Implementation notes

**Built.**
- **Core.**
  - `core/communication/report/outcome.ts`: `ReportOutcome`, `battleOutcome({ perspective, winner })` (a reinforcement counts as the defender side) and `spyOutcome({ success, aborted })`. Relative imports only: the web calls both.
  - `core/communication/report/view.ts`: `ReportListItemView` (`outcome: ReportOutcome | null`).
  - `core/combat/report-survivors.ts`: `ownSurvivors(...)` reads the battle's final stacks and keeps the reader's own lines with `count > 0`. A stack line without `player_id` belongs to its side's owner. It returns `null` when the stored state has no such side.
  - `ReportBattleMetadata` gains `target_name` and `own_survivors`, both optional and filled only at read time.
- **Server.**
  - `ReportRepository.list` returns `ReportListEntry` rows: the report, plus `battle: { perspective, winner }` and `spy: { success, aborted }` from LEFT JOINs on `report_battle` and `report_spy` (`metadata_json->>'success'` / `'aborted'`). It orders by `was_read asc, recorded_at desc, id desc`. `count` is unchanged.
  - `ListReportQuery` maps those fields to the outcome through the core rule; the handler adds `outcome` to each item.
  - `GetReportQuery` (battle) reads the target city's name in parallel (`CityRepository.findById`, now on the port, only for a `city` target) and adds `own_survivors`.
  - `CreateBattleReportCommand`: the defender row's `resources` is the loot taken whenever `loot_applied`, for every battle; it was nothing outside hordes.
- **API client.** `ReportListItemView` for list items; `ReportOutcome` re-exported; `ReportBattleMetadata` gains `target_name` and `own_survivors`.
- **Web.**
  - `report/layout.tsx`: `ReportView`, the one detail layout. It holds the eyebrow (type label · time), one `<h1>` Headline with its tone colour, the `<dl aria-label="L'essentiel">` (capped at 6), the hero, next-step links, `<h2>Détails</h2>`, then « Marquer comme non lu ». The file also holds the shared helpers: `plural`, `resolvePlace`, `placePhrase`, `ReportPlace` and `ReportTroopList`.
  - `report/context.ts`: `ReportContext` (directory, viewer id from the onboarding answer, acting origin, now) and `useReportContext`. Builders are pure functions `(report, context) => view | null`.
  - `report/details.tsx` dispatches through a `Record<ReportType, ReportBuilder>`. When a kind's metadata is missing, it falls back to a generic view (route, amounts, troops).
  - Builders:
    - `views/battle.tsx`: verdict table, bilan, tone, Key facts, next steps, details with the round table folded;
    - `views/movement.tsx`: exploration, base, rebase, transport, collect, reinforcement, delivery;
    - `views/trade.tsx`: trade, caravan;
    - in the existing kind files: spy, spy_detected, interception, contact, occupation, occupation_sabotage, expedition, relic, world_event, guild, terraform, territory_passage, territory_post.
  - The list:
    - group headings « Non lus (N) » and « Déjà lus » under « Tous », one per group the page holds;
    - the outcome word, coloured `text-terminal` / `text-danger` / `text-amber`;
    - places named through `LocationLabel`;
    - `aria-pressed` on the filters.
  - `filter=unread|read` on `/inbox/report` (`validateSearch`). The `report_id` redirect keeps it, and a filter change keeps the open report.
  - `useGetReport` patches the cached list pages in place and refetches only the unread count. `useMarkReportUnread` backs « Marquer comme non lu ».
  - Dock: `inboxEntryPath` opens `/inbox/mail` when only letters are unread.
  - Type labels renamed. `formatSpyRoll` reads « Tirage 42 % · chance 65 % ».
- **No migration.**

**Deviations.**
- Builders are grouped in three `views/` files (battle, movement arrivals, trade and caravan). The other kinds keep their builder in their existing `*-details.tsx` file, next to the lines it reuses. The spec suggested one `views/<kind>.tsx` per kind.
- `own_survivors` keeps the stack lines whose owner is the reader rather than the reader's whole side. An allied helper in a liberation (070) therefore sees only their own survivors, and a defender's survivors include its defenses and militia but never the reinforcements.
- The repository returns the raw join fields (`perspective`, `winner`, `success`, `aborted`). The query, not SQL, turns them into the outcome, so the core rule stays the one place that decides.
- « Récupérer » left the battle « Épaves » section: it is now the « Récupérer les épaves » next step. The collect report gains « Récupérer le reste » when wreckage remains.
- The battle details end with an « Issue » list: occupation result, order, start or end lines, loot taken or carried by the horde, temporary outpost destroyed, attacker retreat. This keeps the outcome flags that do not fit in six Key facts.
- The expedition skirmish rounds are folded in the report only. The expedition dialog keeps them open (`ExpeditionOutcome` gains `foldSkirmish`).
- When only the shelter applied, the defender's « Ressources pillées » reads « aucune · Protégé par l'abri : … ».
- An occupation or sabotage read before the onboarding answer arrives (no viewer id) gets a neutral headline (« Occupation à … », « Sabotage à … »).
