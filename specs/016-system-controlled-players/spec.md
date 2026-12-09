# Slice 016 — System-controlled players

**Status**: As implemented on `main` (brownfield). PvP evidence updated after slice [`024`](../024-player-combat-pvp/spec.md) (O005).

**Index**: System-controlled players

## Summary

The server maintains **system-controlled** players (non-human opponents) that cannot log in (`player:system-controlled`). On boot, `ensureSystemPlayers` creates registered empires if missing: **Alpha** (`the_technological_singularity`, `Core I`) and **Harrow** (`the_ash_liturgy`, `Cinder I` — see [`025`](../025-lawless-human-faction/spec.md)). A recurring **system player tick** job runs the **goal planner** of slice [`058`](../058-smarter-ai-players/spec.md) for each of them: it reads the empire state, generates goals with their requirement chains, places steps on the queues and commits **up to `SYSTEM_MAX_ACTIONS_PER_TICK` (25)** successful commands per tick through the same commands as humans. The priority lists this slice first described (expansion-first ring, economy-first flip, prepends) are superseded; see [Superseded behaviour](#superseded-behaviour-before-slice-058).

**Depends on**: faction ([`004`](../004-faction-domain/spec.md)), bootstrap ([`002`](../002-player-session-auth/spec.md#registration-and-bootstrap)), all game commands invoked by tick actions.

## Boot

`apps/server/src/index.ts`:

1. `ensureSystemPlayers()` — ensures each entry in `SYSTEM_EMPIRE_BOOTSTRAP_ORDER` (`system_controlled: true`).
2. `ensureSystemPlayerTickScheduled({ tick_index: 0 })`.

Constants (`core/player/constant/system.ts`):

| Constant | Value |
| --- | --- |
| `SYSTEM_PLAYER_NAME` | `Alpha` |
| `SYSTEM_PLAYER_FACTION_CODE` | `the_technological_singularity` |
| `SYSTEM_FIRST_CITY_NAME` | `Core I` (roman numerals via `systemCityName`) |
| `HARROW_SYSTEM_PLAYER_NAME` | `Harrow` |
| `HARROW_PLAYER_FACTION_CODE` | `the_ash_liturgy` |
| `HARROW_FIRST_CITY_NAME` | `Cinder I` |
| `SYSTEM_ASH_LITURGY_MIN_DISTANCE_FROM_ALPHA` | `40` (Manhattan, Harrow spawn) |

## Tick pipeline

Since slice [`058`](../058-smarter-ai-players/spec.md) the tick runs a **goal planner**; the fixed category ring of this slice (`base → settle → make-permanent → explore`, economy block, prepends, utility rerank) is removed. Summary (details and constants in 058):

| Piece | Role |
| --- | --- |
| `SYSTEM_PLAYER_TICK_QUEUE` | pg-boss stately queue; the next tick is scheduled `systemPlayerTickIntervalMs()` later: one game minute, at least 2 s real (`app/scheduling/intervals`) |
| `tickSystemPlayers` | Lists system players, reads the human ranking once, runs `runSystemPlayerTick` per player, emits observability and stats (`app/command/player/system/tick.ts`) |
| `collectAiState` | One read pass per round: cities (levels, queues, stock, production, energy, garrison, defenses), outposts, movements, technologies, cells within 25 path steps (`PathFinder.reach`), known settlements and spy reports, incoming attacks (030 visibility), wreckage, caravans, Bourse, pacing (`app/query/player/system/ai-state.ts`) |
| `generateGoalPlans` | Goals with requirement chains and candidate steps, two passes (needs → deficits) (`core/player/system/goal/generator.ts`) |
| `planSystemPlayerSteps` | One step per goal on each building / research / recruitment / defense / Bourse queue, movements and instant actions while slots last; budgets, reserves (`saving`) and troops consumed as steps are placed (`core/player/system/planner.ts`) |
| `executeSystemStep` | Runs each step through the human command; domain refusals (`area:code`) are skipped attempts, anything else is a tick error (`app/command/player/system/execute.ts`) |
| Memory | Goals, decisions, threats, attackers, reserved site, pacing… in `system_player_memory.memory_json` (`core/player/system/memory.ts`, `goal/memory-update.ts`) |

`SYSTEM_MAX_ACTIONS_PER_TICK` stays **25**; a tick replans with a fresh state up to twice while steps succeed.

## Superseded behaviour (before slice 058)

The sections that described the priority lists of this slice — warehouse pressure sorting, expansion-first ring and prepends, frontier queue, outpost logistics FSM, recruit caps, fixed army readiness (20 war machines, 5 + 5, 30 % disruptors), attack scoring by viewport scan — no longer apply. Their replacements: core economy by deficits and pacing (058 §4), outposts placed by deficit weights and claimed with a gatherer (§2), city sites, saving and escort (§3), defense reactions and threat-sized defenses (§5), spy-first raids on fair targets (§6), pacing on the top human (§7), Alpha / Harrow personalities (§8). The requirement gating stays: chains only start a level whose 014 requirements are met, and the commands check again.

Kept from this slice: city defenses policy (ramparts and turrets 1 : 1, minefields after a recent attack, at most half the stock per batch — `planSystemDefenseBuild`, now in `core/player/system/goal/defense.ts` with a threat-sized fill ratio), the movement cap (028), the command center level after 3 saturated ticks, the attack strategy choice from the defender's composition and the siege rule (`core/player/system/goal/battle.ts`), and the AI profiles by player name or faction.

**Defense**: system players never set `default_combat_strategy`, so their cities and outposts defend `balanced`. Battle outcomes against them follow [`010`](../010-troop-movement-combat/spec.md); `battle:finished` is emitted for them too but no socket is connected.

## Player errors (relevant)

| `PlayerError` | Meaning |
| --- | --- |
| `player:system-controlled` | Login blocked for system players |
| `player:not-found` / `player:already-exists` | Bootstrap edge cases |

## Out of scope

Human signup/login ([`002`](../002-player-session-auth/spec.md)).

## Sites of interest ([`049`](../049-exploration-sites-events/spec.md))

System players never run expeditions: their `explore` on a site cell is a plain explore that consumes no visit and draws no event. Active public sites are marked on the known cells (`public_site`) and never chosen as outpost or city sites (058), so the planner does not hit `site:cell-has-site`.

## Relics ([`050`](../050-relics/spec.md))

System players may hold relics, only by capturing a holding city (same theft roll and limits; their Reliquaire level is 0, they never build one). Their passives and drawbacks apply and `on_acquire` / `held_for` world powers fire; they never activate powers, rebuild, study, dig or transfer (`relic:system-player`).

## World events ([`053`](../053-world-events/spec.md))

Harrow owns the horde movements of a « Nuit des cendres »: their troops are created for the movement, outside its economy, and vanish after the battle. `movement.countByPlayer` excludes `world_event_id IS NOT NULL`, so hordes never count toward nor block Harrow's cap; the empire snapshot reads troops by location, so horde troops (always in movement) never enter it. Since slice 058 the AI sells surpluses to a merchant caravan within reach (`caravan` movements) and Harrow sends its own army against human outposts while a « Nuit des cendres » runs; it does not plan around regions; storm and mist apply to system locations too.

## World generation ([`055`](../055-world-generation/spec.md))

System players spawn on livable cells like humans. Since slice 058 the AI measures path distances (`PathFinder.reach`, 25 steps from its cities) for outposts, city sites and scouting; raid targets and travel estimates keep straight-line distances; movements follow paths (055 §4).

## Evidence index

| Area | Paths |
| --- | --- |
| Boot | `apps/server/src/app/command/player/ensure-system.ts`, `core/player/constant/system.ts` |
| Tick (slice 058) | `apps/server/src/app/command/player/system/{tick,execute,emit-observability,emit-stats}.ts`, `app/query/player/system/ai-state.ts`, `core/player/system/{planner,memory,ai-profile,constants,tick-category}.ts`, `core/player/system/goal/*` |
| Jobs | `apps/server/src/adapter/job-queue/player/system-tick.ts`, `app/scheduling/intervals.ts` (`systemPlayerTickIntervalMs`) |

Tests: `apps/server/src/app/command/player/ensure-system.spec.ts`, `app/command/player/system/tick.spec.ts`, `core/player/system/{planner,memory,ai-profile}.spec.ts`, `core/player/system/goal/*.spec.ts`, `core/player/constant/system.spec.ts`; simulation `apps/server/scripts/ai-simulate.ts` (058).

## Fog and reconnaissance (slice 064)

System players ignore the fog: their AI reads the repositories, their reveals only write their bitmap, the `world:cell-unknown` gate skips them, and their explores never stay in reconnaissance. See [`064`](../064-fog-and-reconnaissance/spec.md).

## Territory (slice 065)

System players' cities and permanent outposts claim territory like anyone's and they respect the building ban (same commands). They get no passage alerts; their attacks and spies alert human owners. The AI snapshot marks cells `claimed_by_other` and the planner avoids them. See [`065`](../065-territory/spec.md).

## Halte, redirection et interception (slice 068)

System-controlled players follow the 058 field policy of 068 §12.1 (interceptions, ambushes, redirections home, post returns); their movements can be intercepted and ambushed. They never get stationing alerts. See [`068`](../068-halt-and-interception/spec.md).
