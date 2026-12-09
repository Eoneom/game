# Slice 078 — Objective links and one recruitment notification

**Status**: Implemented on `main` (slice 078).

**Index**: Liens d'objectifs et notification de recrutement: buildings and technologies named by an objective open their detail; one message when a recruitment or fortification batch is done

## Summary

Two small frictions reported by the owner.

**1. A building or technology named in an objective does not open.**
- The Guide asks for named buildings and technologies: 12 of its 26 steps are a `building_level:<code>` or `technology_level:<code>` condition (`core/objective/constant/guide.ts`). Examples: « L'usine de recyclage produit le plastique. Montez-la au niveau 2. », « Architecture 2 débloque l'usine de clonage. », « L'Enceinte accueille vos défenses. »
- The step card (`modules/objective/guide-tab.tsx`) shows the name only inside the hint text. Its « Y aller (Bâtiments) » link opens the whole catalogue (`/city/$cityId/base/building`), without the detail panel.
- The player then has to find the right card among 20 or more. The detail panel already exists for every entry (`detail=building:<code>`, slices 043 and 057), and `EntityLink` opens it from every other screen (slice 067 §3.7).
- The objective read model does not say which building the step names: `ObjectiveView` carries no condition, so the web cannot build the link today.

**2. Recruiting one batch rings once per unit.**
- `progressTroopRecruitment` runs about once per unit: every `max(5 s, time per unit)` real time (`nextTroopRecruitProgressAt`). Each run emits `troop:recruitment-updated` with the city id only.
- On every event the web calls `notifyCompletion('troops', …)` (`modules/troop/ws-listener.ts`). That adds 1 to the « Troupes » dock badge, bursts and glows the dock icon (throttled to one per 3 s, so once per unit when units take 5 s or more), and glows the card.
- A batch of 40 units therefore gives 40 bursts and a badge of « 40 ».
- The CHANTIER radio message « Recrutement terminé : Explorateur. » is guessed on the client. A progress event within 5 s of the batch end counts as the end (`BATCH_END_MARGIN_MS`), read from the cached location activity:
  - it fires twice when two events fall in that window;
  - it never fires when the activity of that city is not in cache (the player is on another city);
  - it never says how many units or where.
- Defenses (`progressDefenseBuild`, `defense:build-updated`) share the same progression and the same listener pattern. They have the same faults.

What changes:

1. **Objective targets.** The server derives the buildings and technologies an objective's condition names, each with its level and whether it is reached. It sends them on every `ObjectiveView`.
2. **Links.** Wherever an objective is shown, each target is an `EntityLink` that opens the main panel with its detail. The Guide's « Y aller » opens the detail of the first target not yet reached. Both open in the current city, or in the oldest city when the player is not in a city.
3. **One notification per batch.** The server emits a new `troop:recruitment-finished` once, when the last unit of a batch is done. The event carries the unit, the count and the city name. The per-unit `troop:recruitment-updated` stays, for data refresh only. The badge, the burst, the glow and the radio message move to the new event: « Recrutement terminé : 40 explorateurs à Ville-Exemple ».
4. **Defenses get the same treatment** with `defense:build-finished`: « Fortification terminée : 12 tourelles à Ville-Exemple ».

**Depends on**:
- [009](../009-troops-stationary/spec.md) (recruitment);
- [017](../017-realtime-websocket/spec.md) (WebSocket events);
- [029](../029-city-defenses/spec.md) (defense builds);
- [043](../043-catalogue-card-grids/spec.md) and [057](../057-game-shell/spec.md) (catalogue detail panel, radio, completion feedback);
- [052](../052-quests-and-achievements/spec.md) (objectives);
- [066](../066-first-steps/spec.md) (the Tutorial follows the Guide link);
- [067](../067-ui-consistency/spec.md) (`EntityLink`).

## Decisions (locked)

| Topic | Decision |
| --- | --- |
| Source of the targets | **Server.** A pure `conditionTargets(condition)` in `core/objective/condition.ts` reads the condition. `toObjectiveView` adds `targets` to every `ObjectiveView`. Any objective whose condition names a building or technology (Guide today, a later Story quest or Task) gets links without web copy. |
| What is a target | A `state` condition on `building_level:<code>` or `technology_level:<code>`, at any depth of `all` / `any`. Counters, troop roles and other metrics are not targets. |
| Which elements link | The target names, shown in a new target line, and the Guide's « Y aller ». The hint prose stays plain text. |
| City of the link | The current city (HUD location). Otherwise (on an outpost, or no location yet) the player's **oldest city**: the first of `GET /city`, which gets a fixed order, oldest claim first. No picker: the HUD location switcher already changes city in place. |
| « Y aller » | When the step has targets, it opens the detail of the first target not reached, else of the first target. Label « Y aller (Centre de recyclage) ». Steps without targets keep today's link. |
| Not built / locked | The detail opens as from any catalogue card: level 0, its requirements as links, « Construire » / « Rechercher » disabled with its reason. |
| Notification unit | **One per batch.** A batch is one recruitment (or fortification) request: one unit type and one count, started directly or from the queue. Three queued batches give three messages, each naming its unit. |
| Per-unit events | Kept: they refresh the troop counts, the queue bar and the dashboards while the batch runs. The web listener stops giving any feedback on them. |
| Finish event | New `troop:recruitment-finished` and `defense:build-finished`, emitted once by the progress command that adds the last units. |
| Count | The batch's ordered count, carried in the progress job as `total_count` from the start. Jobs already in flight at deploy have none: the event sends `count: null` and the copy drops the number. |
| Cancel | No finish event and no message: the player cancelled it, and the HTTP answer already refreshes the panel. Units already made stay (unchanged). |
| Dock badge | Counts finished batches, not progress events. |
| Defenses | Same treatment, same rules. |
| Notification preferences | None exist today and none are added. |

## Vocabulary (to add to `CONTEXT.md` on implementation)

| Term | Meaning | Avoid |
| --- | --- | --- |
| Objective target (FR « cible ») | A building or technology at a level that an Objective's condition names, sent with the Objective and shown as a link to its detail. | requirement (the catalogue requirements of 014), goal, AI goal |
| Batch (FR « recrutement », « fortification ») | One recruitment or fortification request: one unit or defense type and a count. It is started directly or from the queue, its units appear one by one, and it notifies once when its last unit is done. | order (an Order is an exchange offer), queue item (only while it waits), wave |

## 1. Objective targets (server)

### 1.1 Derivation

`conditionTargets(condition: ObjectiveCondition): ObjectiveTarget[]` in `core/objective/condition.ts` (relative imports, as the file has today):

- walks the condition in order, through `all` and `any`;
- keeps every `state` condition whose metric is `building_level:<code>` with `<code>` in `BuildingCode`, or `technology_level:<code>` with `<code>` in `TechnologyCode`; unknown codes are skipped;
- returns `{ kind: 'building' | 'technology', code, level: target }`;
- when the same entry appears twice, keeps one entry with the highest level, at its first position.

`ObjectiveTarget` is a discriminated union, so `code` is typed by `kind`.

| Guide step | Targets |
| --- | --- |
| `guide_recycling` | Centre de recyclage niv. 2 |
| `guide_farm` | Ferme à champignons niv. 2 |
| `guide_energy` | Panneau solaire niv. 2 |
| `guide_storage` | Entrepôt de plastique niv. 1, Entrepôt de champignon niv. 1 |
| `guide_lab` | Laboratoire de recherche niv. 1 |
| `guide_architecture`, `guide_architecture_2` | Architecture niv. 1, niv. 2 |
| `guide_cloning` | Usine de clonage niv. 1 |
| `guide_command_center` | Centre de commandement niv. 1 |
| `guide_wall` | Enceinte niv. 1 (opens in Défense, see §2.2) |
| `guide_water` | Purificateur d'eau niv. 1 |
| `guide_trading_post` | Comptoir d'échange niv. 1 |
| the 14 other steps | none (counters, troop roles, alliance, guild) |

Tasks have no targets: their condition is a `counter_delta`. Their draw eligibility (`eligible`) is not shown. Story quests use `story:*` metrics only, and achievements and world event rewards have no condition with a target. They all send `targets: []` today.

### 1.2 Read model

`ObjectiveView` (`core/objective/view.ts`) gains:

```ts
/** A building or technology the objective's condition names (slice 078). */
export type ObjectiveTargetView =
  | { kind: 'building', code: BuildingCode, level: number, reached: boolean }
  | { kind: 'technology', code: TechnologyCode, level: number, reached: boolean }

/** Slice 078: in condition order; empty when the condition names none. */
targets: ObjectiveTargetView[]
```

`toObjectiveView` (`app/query/objective/view.ts`) fills it from `objectiveCondition(row, STORY_QUESTS)`:

| Row status | `reached` |
| --- | --- |
| `active` | `values.metrics[metric] >= level`. The metric is already loaded by `loadProgressValues`; `building_level` is the player's highest level in any city (`getMaxLevelsForPlayer`), technologies are player-wide. |
| `completed`, `claimed` | `true` |
| `skipped`, `expired` | `false` |

No extra query: the values are the ones progress already reads. Every reader of `toObjectiveView` gets the field: `GET /objective`, and the answers of `POST /objective/claim`, `POST /objective/skip` and `POST /objective/task/reroll`.

## 2. Objective links (web)

### 2.1 Target line

A new `ObjectiveTargets` component in `modules/objective/parts.tsx` renders `targets` when not empty:

- a caption « À atteindre » (`text-caption uppercase text-label`, like « Récompense »);
- then one item per target, in an `<ul>` with `aria-label="À atteindre"`;
- each item is an `EntityLink` (`ui/entity-link.tsx`) with `thumb`, `cityId` set (§2.3) and the text « Centre de recyclage niv. 2 » (name from `entityName`, then `niv. <level>`, `formatInteger` for the level);
- a reached target adds « ✓ » in `text-terminal` (`aria-hidden`) and a visually hidden « (atteint) ».

| Place | Change |
| --- | --- |
| Guide tab, step card (`GuideStepCard`, `guide-tab.tsx`) | The target line under the hint, before the progress bar. |
| Dashboard « Objectifs » strip (`modules/location/dashboard/objectives-strip.tsx`, city and outpost dashboards) | After the step title, the targets as `EntityLink`s without thumbnail, separated by « · »: « Étape 1/26 · Relancer le recyclage · Centre de recyclage niv. 2 ». The card title still links to `/objectives`. |
| Quêtes tab (`StoryStep`) and Tâches tab (`TaskCard`) | The same target line, rendered when `targets` is not empty. Never today (§1.1); it is ready for later content. |
| Succès tab, world event rewards, « Étapes terminées » list | Unchanged: no condition, or only closed codes. |
| Admin objectives page | Unchanged. |

**Hint names.** Two Guide hints name buildings differently from the catalogue, so the hint and the link would disagree. They are aligned in `GUIDE_STEP_COPY`:

| Step | Today | After |
| --- | --- | --- |
| `guide_recycling` | « L'usine de recyclage produit le plastique. Montez-la au niveau 2. » | « Le centre de recyclage produit le plastique. Montez-le au niveau 2. » |
| `guide_farm` | « La champignonnière nourrit la colonie. Montez-la au niveau 2. » | « La ferme à champignons nourrit la colonie. Montez-la au niveau 2. » |

### 2.2 Link target

The link reuses `RequirementLink`'s mapping (`modules/requirement/link.tsx`), exported as `catalogueTarget(entry)`:

| Target | Route | `detail` |
| --- | --- | --- |
| Building | `/city/$cityId/base/building` | `building:<code>`, e.g. `building:recycling_plant` |
| Enceinte (`city_wall`) | `/city/$cityId/base/defense` | `defense:city_wall` (it is built from Défense, slice 043) |
| Technology | `/city/$cityId/base/technology` | `technology:<code>`, e.g. `technology:architecture` |

**What the player sees:**
- **Not built yet:** the detail shows level 0, the requirements (each a link) and the disabled « Construire » with its reason, as a click on its card does.
- **Locked technology:** the same, with « Rechercher ».
- **Hidden building:** another guild's building or an undiscovered Reliquaire. `BuildingPage` drops the selection and shows the list. No Guide step names one, and a test keeps it so (§Testing).

### 2.3 City of the link

`useObjectiveCity()` in `modules/objective/hooks.ts` returns:
- the current city (`useLocation().cityId`);
- otherwise, the first city of `useListCities()`;
- otherwise `null`.

It replaces `useDefaultClaimCity` in `page.tsx`, which already does the same.

**The city list order.**
- `GET /city` has no order today: `CityRepository.list` has no `ORDER BY`.
- It gets `ORDER BY claimed_since, id`, so « the first city » is the oldest, the same one every time.
- The HUD location switcher reads the same list, so it shows the oldest city first too. That matches the founding order players see today in practice.

**Other cases:**
- With `cityId === null` (no city loaded yet), the names are plain text, as `EntityLink` does with `cityId={null}`.
- On an outpost dashboard, the strip links to the oldest city. Its « Récupérer » keeps its city select (unchanged).
- For a building, `reached` reflects the best city: the city that opens may show a lower level. That is expected, since the detail is per city.

### 2.4 « Y aller »

`guideLink(target, cityId, targets)` (`guide-tab.tsx`) returns `{ to, params, search? }`:
- when `targets` is not empty and `cityId` is set, the `catalogueTarget` of the first target with `reached === false`, else of the first target, with `search: { detail }`;
- otherwise today's result.

The label becomes « Y aller (<entity name>) » when it opens a detail, and stays « Y aller (Bâtiments) » etc. otherwise. `GUIDE_STEP_COPY[code].link` does not change: it still names the dock entry, so the `GUIDE_STEP_DOCK_LINK` match test stays valid.

**Tutorial** (`modules/onboarding/tutorial/tutorial.tsx`): the last bubble's « follow » navigation passes the current step's `targets` and the `search`. A player who ends the Tutorial on « Relancer le recyclage » lands on the Centre de recyclage detail.

### 2.5 Keyboard and accessibility

- Every target is a real anchor (TanStack `Link` through `RequirementLink`): Tab reaches it, Enter opens it, middle-click opens a new tab, and the global amber `:focus-visible` outline applies.
- The link text names the entry and the level, so it reads alone in a links list. The thumbnail has `alt=""`.
- « ✓ » is `aria-hidden`; « (atteint) » is visually hidden text. Colour is never the only sign.
- `RequirementLink` stops the click from reaching a clickable parent (unchanged).
- Opening the detail behaves as from any catalogue link today: the main panel changes and the detail panel opens. Back returns to the objectives (`useDetail` history rule, slice 057).
- **Guard tests** in `apps/web/src/ui` stay green: `consistency-guard.test.ts` (levels via `formatInteger`), `a11y-guard.test.ts` (solid text tokens, no opacity below 80), `palette-contrast.test.ts` (no new colour token) and `a11y.test.tsx`. `a11y.test.tsx` gains one axe case: « Guide step card with targets ».

## 3. One notification per batch (server)

### 3.1 Today

| Step | Code | Event |
| --- | --- | --- |
| Start | `startTroopRecruitment` pays and schedules `troop.recruit.progress` (`singletonKey: city_id`) with `remaining_count`, `finish_at`, `started_at`, `last_progress` | none |
| Each run | `progressTroopRecruitment` adds `floor(units due)` to the stack and reschedules after `max(5 s, time per unit)` real time | `troop:recruitment-updated { city_id }` |
| Last run | adds the rest and starts the next queued batch (`processTroopRecruitQueue`) | the same `troop:recruitment-updated` |
| Cancel | `cancelTroop` keeps the units made, refunds the rest, cancels the job and starts the next queued batch | none |

Defenses: `startDefenseBuild` / `progressDefenseBuild` / `cancelDefenseBuild`, `defense.build.progress`, `defense:build-updated`. The same steps apply, plus the occupation freeze and resume (`freezeDefenseBuildIfOccupied`, `resumeFrozenDefenseBuild`, slice 070), which reschedule the job.

### 3.2 Batch size in the job

`TroopRecruitProgressJobData` and `DefenseBuildProgressJobData` (`app/port/job-queue.ts`) gain `total_count?: number`.

- Set to `count` by `startTroopRecruitment` and `startDefenseBuild`.
- Copied unchanged by every reschedule: `progressTroopRecruitment`, `progressDefenseBuild`, `freezeDefenseBuildIfOccupied`, `resumeFrozenDefenseBuild`.
- Passed through by the workers (`adapter/job-queue/register-workers.ts`) and by `getPending…Progress`.
- Optional, because jobs already in the queue at deploy have none.

### 3.3 Finish events

New `AppEvent` members (`core/events.ts`):
- `TroopRecruitmentFinished = 'troop:recruitment-finished'`;
- `DefenseBuildFinished = 'defense:build-finished'`.

Payloads (`app/event-bus.ts`, re-exported types in `packages/api-client/src/events.ts`):

```ts
/** `troop:recruitment-finished` (slice 078): the last unit of a batch is done. */
export type TroopRecruitmentFinishedEventPayload = {
  player_id: string
  city_id: string
  city_name: string
  troop_code: TroopCode
  /** The batch's ordered count; null for a batch started before slice 078. */
  count: number | null
  /** The batch's start: with the city, identifies the batch. */
  started_at: number
}

/** `defense:build-finished` (slice 078). */
export type DefenseBuildFinishedEventPayload = {
  player_id: string
  city_id: string
  city_name: string
  defense_code: DefenseCode
  count: number | null
  started_at: number
}
```

**Emission rules:**
- `progressTroopRecruitment` emits `TroopRecruitmentFinished` when `progressed.recruitment === null`, that is, when the run added the last units. It emits after `processTroopRecruitQueue` and after `TroopRecruitmentUpdated`, so the client's refresh is already queued.
- The city name is read with `repository.city.get(city_id)` at that moment only, so mid-batch runs pay no extra read.
- `progressDefenseBuild` does the same, but not on a run frozen by an occupation, which returns early as today.
- Exactly one finish event per batch. The early returns (the troop no longer the player's, the city no longer the player's) emit nothing, as today.
- A retried job (the transaction failed after the emit) may emit twice. The web replaces the message in place, by an id built from `city_id` and `started_at` (§4.2).
- `ws.ts` forwards both to the owner's game connection, like `TroopRecruitmentUpdated`.
- `TroopRecruitmentUpdated` and `DefenseBuildUpdated` keep their payload and timing.
- The `troops_recruited` and `defenses_built` counters (slice 052) are unchanged.
- System-controlled Players get the events too. Nothing listens: they have no connection.

### 3.4 Cases

| Case | What happens |
| --- | --- |
| Batch of 40 runs to its end | 40 (or fewer) `…-updated` events refresh the screens; one `…-finished` with `count: 40`. |
| Three batches queued | Three finish events, one per batch, each naming its unit and count. |
| Cancel mid-batch | No finish event. Units made stay, the rest is refunded, the next queued batch starts (unchanged). |
| Queued batch dropped at start (resources, requirement) | Unchanged: `…:queue-item-dropped` and its CHANTIER error message. No finish event. |
| Defense batch frozen by an occupation | No event while frozen. After the liberation it resumes and sends its finish event at the end, with `total_count` carried through. |
| Batch in flight at deploy (job without `total_count`) | Finish event with `count: null`. |
| Player offline at the end | Nothing is replayed at login (unchanged): the screens show the finished stacks. |
| Old browser tab not reloaded after the deploy | It ignores the new events and keeps its old per-unit feedback until « Recharger » (062 version notice). |

## 4. One notification per batch (web)

### 4.1 Per-unit events: refresh only

`modules/troop/ws-listener.ts`, on `TroopRecruitmentUpdated`:
- keeps the invalidations (`troopKeys.cityList`, `cityKeys.detail`, `activityKeys.all`);
- drops `recruitmentFinishedRadio` and `notifyCompletion`.

`modules/defense/ws-listener.ts`, on `DefenseBuildUpdated`: the same with `defenseKeys.list`.

The onboarding refresh (`ONBOARDING_REFRESH_EVENTS`) keeps listening to the per-unit events, because the first unit can reveal a Dock entry.

### 4.2 Finish events: the one notification

On `TroopRecruitmentFinished` (`modules/troop/ws-listener.ts`):
- `pushRadio(recruitmentFinishedRadio(payload))`;
- `notifyCompletion('troops', payload.troop_code)`: the badge +1, the dock burst and glow, and the card glow when « Troupes » is open;
- invalidates `troopKeys.cityList(city_id)` and `activityKeys.all`, since the next batch may have started.

`DefenseBuildFinished` does the same with `fortificationFinishedRadio` and `'defense'`.

The radio message (`modules/location/worksite.ts`, built from the payload, no more cache lookup):

| Field | Value |
| --- | --- |
| `id` | `recruitment-finished-<city_id>-<started_at>` (troops), `fortification-finished-<city_id>-<started_at>` (defenses) |
| `channel` | `chantier` (fades after 6 s, as today) |
| `text` | see the copy table |
| `link` | `/city/<city_id>/base/troop`, `detail=troop:<code>` (troops); `/city/<city_id>/base/defense`, `detail=defense:<code>` (defenses), as today |

**Copy** (`countedName(count, name, plural)` in `worksite.ts`):
- `count === 1` gives `formatInteger(1)` and the name with its first letter lowercased;
- `count > 1` gives `formatInteger(count)` and the plural;
- `null` gives the plural without a number.

| Case | French |
| --- | --- |
| Troops, 40 | « Recrutement terminé : 40 explorateurs à Ville-Exemple » |
| Troops, 1 | « Recrutement terminé : 1 explorateur à Ville-Exemple » |
| Troops, 1 200 | « Recrutement terminé : 1 200 transporteurs légers à Ville-Exemple » |
| Troops, unknown count | « Recrutement terminé : explorateurs à Ville-Exemple » |
| Defenses, 12 | « Fortification terminée : 12 tourelles à Ville-Exemple » |
| Defenses, unknown count | « Fortification terminée : tourelles à Ville-Exemple » |

`TroopTranslations` and `DefenseTranslations` gain a required `plural` (lowercase). Proposed forms:

| Troops | | | |
| --- | --- | --- | --- |
| Explorateur → explorateurs | Colon → colons | Transporteur léger → transporteurs légers | Fermier → fermiers |
| Recycleur → recycleurs | Traqueur → traqueurs | Assembleur → assembleurs | Convoyeur → convoyeurs |
| Moissonneur → moissonneurs | Récupérateur → récupérateurs | Légionnaire → légionnaires | Intercepteur → intercepteurs |
| Troupier de choc → troupiers de choc | Béhémoth d'assaut → béhémoths d'assaut | Machine de guerre → machines de guerre | Perturbateur → perturbateurs |
| Unité prime → unités primes | Drone d'assaut → drones d'assaut | Émissaire des cendres → émissaires des cendres | Pèlerin du bûcher → pèlerins du bûcher |
| Char d'ossements → chars d'ossements | Acolyte des spores → acolytes des spores | Lecteur de ferraille → lecteurs de ferraille | Horde pénitente → hordes pénitentes |
| Lancier spectre → lanciers spectres | Cultiste hémorragique → cultistes hémorragiques | Titan de cendre → titans de cendre | Spore errante → spores errantes |
| Porte-germe → porte-germes | Portefaix mycélien → portefaix mycéliens | Cultivateur symbiote → cultivateurs symbiotes | Décomposeur → décomposeurs |
| Garde-racine → gardes-racines | Essaim de spores → essaims de spores | Colosse fongique → colosses fongiques | Hurleur toxique → hurleurs toxiques |
| Vigie → vigies | Ingénieur de campagne → ingénieurs de campagne | Camion de ravitaillement → camions de ravitaillement | Intendant → intendants |
| Ferrailleur → ferrailleurs | Grenadier → grenadiers | Dragon mécanisé → dragons mécanisés | Char de siège → chars de siège |
| Mortier mobile → mortiers mobiles | Ingénieur de chantier → ingénieurs de chantier | Caravane blindée → caravanes blindées | Mégaporteur → mégaporteurs |
| Garde d'élite → gardes d'élite | Brise-murs → brise-murs | Fouilleur → fouilleurs | Ombre → ombres |
| Charognard → charognards | | | |

| Defenses | | | |
| --- | --- | --- | --- |
| Rempart → remparts | Tourelle → tourelles | Champ de mines → champs de mines | Batterie plasma → batteries plasma |
| Générateur de bouclier → générateurs de bouclier | Mur de mycélium → murs de mycélium | Nuage de spores → nuages de spores | Artillerie de position → pièces d'artillerie de position |
| Barbelés → barbelés | Canon électromagnétique → canons électromagnétiques | Leurres holographiques → leurres holographiques | Bastion mobile → bastions mobiles |
| Tourelle lourde → tourelles lourdes | | | |

Two defense names are already plural (Barbelés, Leurres holographiques). Their singular stays the lowercased name: « 1 barbelés ».

**Removed:** `recruitmentFinishedRadio(cityId)` and `fortificationFinishedRadio(cityId)` (cache-based), `BATCH_END_MARGIN_MS`, and the `'recruitment' | 'fortification'` kinds of `finishedCode`, which keeps `'building'`. The burst throttle comment in `ui/shell/completion.ts` (« Recruitment progress fires per unit ») is reworded: the throttle stays for buildings finishing together.

## HTTP and API client

- **No new endpoint.**
- `ObjectiveView.targets` (§1.2) is added to `GET /objective` and to the answers of `POST /objective/claim`, `POST /objective/skip` and `POST /objective/task/reroll`. The API client re-exports `ObjectiveTargetView` with the other objective read models.
- `GET /city`: cities ordered by `claimed_since`, then `id`.
- WebSocket: `troop:recruitment-finished` and `defense:build-finished`, payload types in `packages/api-client/src/events.ts`.

## Web UI

| Place | Change |
| --- | --- |
| `modules/objective/parts.tsx` | `ObjectiveTargets` (§2.1). |
| `modules/objective/guide-tab.tsx` | Target line; `guideLink` with targets and `search`; « Y aller (<name>) ». |
| `modules/objective/story-tab.tsx`, `tasks-tab.tsx` | Target line when not empty. |
| `modules/objective/hooks.ts`, `page.tsx` | `useObjectiveCity` replaces `useDefaultClaimCity`. |
| `modules/objective/translations.ts` | `OBJECTIVE_COPY.targets` « À atteindre », `reached` « (atteint) », `levelShort(level)` « niv. N »; the two hint names aligned with the catalogue (§2.1). |
| `modules/location/dashboard/objectives-strip.tsx` | Targets after the step title. |
| `modules/onboarding/tutorial/tutorial.tsx` | Follow opens the target's detail. |
| `modules/requirement/link.tsx` | `catalogueTarget` exported. |
| `modules/troop/ws-listener.ts`, `modules/defense/ws-listener.ts` | Per-unit events refresh only; finish events notify. |
| `modules/location/worksite.ts` | Payload-based finish messages, `countedName`; cache-based versions removed. |
| `modules/troop/translations.ts`, `modules/defense/translations.ts` | `plural` on every entry. |
| `ui/shell/completion.ts` | Comment only. |

## Constants

| Constant | Value |
| --- | --- |
| `BATCH_END_MARGIN_MS` (web) | Removed. |
| `TROOP_RECRUIT_PROGRESS_MIN_INTERVAL_MS` | Unchanged, 5 000 ms real time. |
| `BURST_THROTTLE_MS` | Unchanged, 3 000 ms. |

## Persistence and migration

- No migration and no data step.
- pg-boss job data gains the optional `total_count`. Jobs in the queue at deploy run unchanged and end with `count: null`.
- Queued batches (`troop_recruit_queue`, `defense_build_queue`) get `total_count` when they start.
- The `ORDER BY` on `city` uses existing columns; the index on `player_id` covers the filter.

## Testing

| Area | Cases |
| --- | --- |
| `core/objective/condition.spec.ts` | `conditionTargets`: one building; `all` of two warehouses in order; a technology; nested `any`; counters, `troops_owned`, `story:*` ignored; duplicate entry keeps the highest level; unknown code skipped. Every Guide step with a `building_level` or `technology_level` condition has targets, and no target is the Reliquaire or a guild building. |
| `app/query/objective` (view spec) | `targets` on an active step with `reached` from the values; `true` once completed or claimed; `[]` for tasks and story quests. |
| `app/command/troop/progress-recruit.spec.ts` | No finish event mid-batch; one at the last run, after the queue advanced, with `city_name`, `troop_code`, `count = total_count`, `started_at`; `count: null` without `total_count`; the rescheduled job keeps `total_count`; no event when the troop is not the player's. |
| `app/command/troop/start-recruit.spec.ts`, `cancel.spec.ts` | The job gets `total_count = count`; cancel emits no finish event. |
| `app/command/defense/progress-build.spec.ts`, `start-build.spec.ts`, `cancel.spec.ts` | The same for defenses; a frozen run emits nothing. |
| `app/command/occupation` specs | Freeze and resume carry `total_count`. |
| `web/ws.spec.ts` | Both finish events reach the owner only. |
| City list | `GET /city` returns the oldest claim first. |
| `modules/objective/guide-link.test.ts` | « Y aller » opens `detail=building:recycling_plant` on `guide_recycling`, `detail=defense:city_wall` on `guide_wall`, `detail=technology:architecture` on `guide_architecture`, and the first unreached warehouse on `guide_storage`; steps without targets keep today's link; the dock entry match still holds. |
| `modules/objective/page.test.tsx` | Target links with `href` `/city/c1/base/building?detail=building%3Arecycling_plant`; « ✓ » and « (atteint) » on a reached target; plain text without a city; the oldest city when not in a city. |
| Dashboard strip test | Targets linked on a city and on an outpost dashboard. |
| `modules/onboarding/tutorial/tutorial.test.tsx` | Follow lands on the step's target detail. |
| `modules/troop/ws-listener.test.ts`, `modules/defense/ws-listener.test.ts` | A progress event pushes no radio and leaves the badge at 0; a finish event pushes one CHANTIER message with the copy and the detail link, adds 1 to the badge, and the same event twice keeps one message. |
| `modules/location/worksite.test.ts` | `countedName` for 1, 40, 1 200 (narrow no-break space from `formatInteger`) and `null`. |
| Translations test | Every `TroopCode` and `DefenseCode` has a non-empty lowercase `plural`. |
| `ui/a11y.test.tsx` | Axe on a Guide step card with targets. The four guard tests stay green. |

## Out of scope

- **Troop roles in the Guide** (« 3 éclaireurs », « 2 transporteurs », « 10 unités de combat »): a role maps to one or several faction units, so a link needs a choice of unit. Possible follow-up: link the faction's cheapest unit of the role.
- **Links inside the hint prose and Story quest texts** (« au Reliquaire »): they stay plain text.
- **A city picker** for the link.
- **Notification settings** (mute a channel), and browser notifications.
- **A summary at login** of batches finished while offline.
- **Building upgrades and research**: they already notify once per level (`building:upgrade-finished`, `technology:research-finished`).

## Updates to other specs

| Spec | Change |
| --- | --- |
| [009](../009-troops-stationary/spec.md) | Recruitment progress emits `troop:recruitment-updated` per run (refresh) and `troop:recruitment-finished` once per batch (notification, slice 078). |
| [017](../017-realtime-websocket/spec.md) | Event table: `troop:recruitment-finished` and `defense:build-finished`, with their payloads. |
| [029](../029-city-defenses/spec.md) | API line: `defense:build-updated` (refresh) and `defense:build-finished` (CHANTIER message). |
| [052](../052-quests-and-achievements/spec.md) | `ObjectiveView.targets`; the Guide card's target line and « Y aller » opening the detail. |
| [057](../057-game-shell/spec.md) | Implementation notes « Completion » and « Radio »: recruitment and fortification feedback come from their finish events, once per batch, with count and city; the badge counts batches. |
| [066](../066-first-steps/spec.md) | The Tutorial's follow opens the current step's target detail. |
| [067](../067-ui-consistency/spec.md) | §3.7 places using `EntityLink`: the objective target line and the dashboard strip. |
| [042](../042-city-dashboard/spec.md) | The « Objectifs » strip shows the step's targets as links. |

## Files (expected)

- **Server core:** `apps/server/src/core/objective/condition.ts`, `view.ts`, `core/events.ts`.
- **Server app:**
  - `app/query/objective/view.ts`, `app/event-bus.ts`, `app/port/job-queue.ts`;
  - `app/command/troop/start-recruit.ts`, `progress-recruit.ts`;
  - `app/command/defense/start-build.ts`, `progress-build.ts`;
  - `app/command/occupation/end.ts`.
- **Server adapter:**
  - `adapter/job-queue/troop/recruit.ts`, `defense/build.ts`, `register-workers.ts`;
  - `adapter/database/repository/city.ts`.
- **Server web:** `web/ws.ts`.
- **Specs:** the matching `*.spec.ts` files and `app/test-support/neutral` doubles if the job data type is mirrored there.
- **API client:** `packages/api-client/src/events.ts`, `index.ts`.
- **Web modules:**
  - `apps/web/src/modules/objective/{parts,guide-tab,story-tab,tasks-tab,hooks,page,translations}.tsx?`;
  - `modules/location/dashboard/objectives-strip.tsx`, `modules/onboarding/tutorial/tutorial.tsx`, `modules/requirement/link.tsx`;
  - `modules/troop/{ws-listener,translations}.ts`, `modules/defense/{ws-listener,translations}.ts`, `modules/location/worksite.ts`.
- **Web shared UI:** `ui/shell/completion.ts`, `ui/a11y.test.tsx`.

## Numbers confirmed on review

1. **One message per batch**, not one when the city's whole queue is empty. Three queued batches give three messages.
2. **Copy**: « Recrutement terminé : 40 explorateurs à <ville> » and « Fortification terminée : 12 tourelles à <ville> ». Lowercase unit names mid-sentence, and the plural table above, notably « gardes-racines », « pièces d'artillerie de position » and « 1 barbelés ».
3. **Defenses get the same treatment** as troops.
4. **City of the links**: the current city, else the oldest city. No picker. `GET /city` sorted oldest first.
5. **Target line** on the Guide card and the dashboard strip, with the caption « À atteindre » and « niv. N ».
6. **« Y aller »** opens the first target not reached. Its label becomes « Y aller (Centre de recyclage) ».
7. **The « Troupes » and « Défense » dock badges** count finished batches.
8. **No message on cancel.**
9. **Troop-role steps** (« Premiers éclaireurs », « Transporteurs », « Une garnison ») stay without a unit link in this slice.
10. **Hint wording**: « usine de recyclage » becomes « centre de recyclage » and « champignonnière » becomes « ferme à champignons », to match the catalogue names the links show.

## Implementation notes

**Built.**
- **Core.** `conditionTargets(condition)` and the `ObjectiveTarget` union in `core/objective/condition.ts` (the `BuildingCode` and `TechnologyCode` imports become value imports, still relative). `ObjectiveTargetView` and `ObjectiveView.targets` in `core/objective/view.ts`. `AppEvent.TroopRecruitmentFinished` and `AppEvent.DefenseBuildFinished` in `core/events.ts`.
- **App.**
  - `toObjectiveView` fills `targets` from the condition and the values progress already loads (no extra query); `reached` follows the status table of §1.2.
  - `TroopRecruitProgressJobData` and `DefenseBuildProgressJobData` gain the optional `total_count`. `startTroopRecruitment` and `startDefenseBuild` set it to `count`; `progressTroopRecruitment`, `progressDefenseBuild`, `freezeDefenseBuildIfOccupied` and `resumeFrozenDefenseBuild` carry it unchanged.
  - `progressTroopRecruitment` emits `TroopRecruitmentFinished` after the queue advanced and after `TroopRecruitmentUpdated`, only on the run that adds the last units; it reads the city name with `repository.city.get` at that moment only. `progressDefenseBuild` does the same with the city it already reads for its ownership check (no extra read), and nothing on a frozen run or a city that changed hands.
- **Adapter.** The pg-boss schedule functions write `total_count` only when set and `getPending…Progress` returns it; the workers pass it through. `PostgresCityRepository.list` orders by `claimed_since`, then `id`.
- **Web (server).** `ws.ts` forwards both finish events with their whole payload to the owner's game connection.
- **API client.** `ObjectiveTargetView` re-exported with the objective read models; `TroopRecruitmentFinishedEventPayload` and `DefenseBuildFinishedEventPayload` in `events.ts`.
- **Web.**
  - `ObjectiveTargets` and `ObjectiveTargetLink` in `modules/objective/parts.tsx`; the Guide card (under the hint, before the progress bar), the Quêtes and Tâches cards (rendered only when `targets` is not empty) and the dashboard « Objectifs » strip (after the step title, no thumbnail) use them.
  - `guideLink(target, cityId, targets)` returns `{ to, params, search?, label }`: the label is the entity name when it opens a detail, the dock label otherwise. `catalogueTarget` is exported from `modules/requirement/link.tsx`.
  - `useObjectiveCity()` in `modules/objective/hooks.ts` replaces the page's `useDefaultClaimCity`. The Tutorial's follow passes the step's targets and the `search`.
  - Listeners: the per-unit events only invalidate; the finish events push the CHANTIER message (`recruitmentFinishedRadio(payload)`, `fortificationFinishedRadio(payload)`, id `…-finished-<city_id>-<started_at>`), call `notifyCompletion` with the unit code and invalidate the city's stacks and the activity. `countedName` in `worksite.ts`; `BATCH_END_MARGIN_MS` and the cache-based versions removed; `finishedCode` keeps only `'building'`.
  - `plural` on every `TroopTranslations` (53) and `DefenseTranslations` (13) entry, with the forms of the table above. The two Guide hints use the catalogue names.

**Deviations.**
- `useObjectiveCity` reads the location through `useOptionalLocation` (not `useLocation`), so the strip and the Tutorial can use it without a provider guarantee; with a provider the result is the same. The city dashboard test mock gains `useOptionalLocation` for that reason.
- `guideLink` also returns the link label (`label`), so the card and any other caller share the « Y aller (<name>) » rule.
- On the Quêtes card the target line comes after the progress bar, on the Tâches card before it; neither renders today (no target, §1.1).
- For cities claimed before slice 065, `claimed_since` is the migration time of `00041_territory` for all of them, so their order falls back to `id`: stable (always the same city), but not necessarily the founding order.

**Migration and boot.** None: no migration and no data step. The new job field is optional; jobs already queued at deploy end with `count: null`.

**Tests.** `core/objective/condition.spec.ts` (targets: one building, `all` order, technology, nested `any`, ignored metrics, duplicate, unknown code, the 12 Guide steps, no Reliquaire or guild entry); `app/query/objective/view.spec.ts` (new); `adapter/database/repository/city.spec.ts` (new, compiled SQL of the order); progress, start and cancel specs for troops and defenses; occupation freeze and resume; `web/ws.spec.ts`; web `guide-link`, `page`, `objectives-strip`, `tutorial`, troop and defense `ws-listener`, `worksite` (with the `plural` check for every code) tests, and the axe case « Guide step card with targets » in `ui/a11y.test.tsx`.
