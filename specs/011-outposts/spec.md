# Slice 011 — Outposts

**Status**: As implemented on `main` (brownfield).

**Index**: Outposts

## Summary

**Outposts** are player-owned map locations on cells (`OutpostType` temporary vs permanent). Created via movement/base saga; permanent conversion via API. Temporary outposts can be removed when superseded; permanent outposts gather resources on a dedicated job. Warehouse capacity scales with logistics technology via `OutpostService.getWarehousesCapacity`.

**Depends on**: movement ([`010`](../010-troop-movement-combat/spec.md)), resources ([`015`](../015-resources-model/spec.md)), world cells ([`005`](../005-world-grid-visibility/spec.md)).

## HTTP

| Method | Path | Auth | Handler |
| --- | --- | --- | --- |
| `GET` | `/outpost` | yes | `outpostListHandler` |
| `GET` | `/outpost/:outpost_id` | yes | `outpostGetHandler` |
| `PUT` | `/outpost/permanent` | yes | `outpostSetPermanentHandler` |
| `PUT` | `/outpost/:outpost_id/combat-strategy` | yes | `outpostSetCombatStrategyHandler` — garrison defense strategy, see [`009`](../009-troops-stationary/spec.md#garrison-defense-strategy-024) |

Missing `outpost_id` where required → **400** + `outpost_id:not-found` (`RequestError`).

| `OutpostError` | Meaning |
| --- | --- |
| `outpost:not-found` | Unknown outpost |
| `outpost:not-owner` | Wrong player |
| `outpost:limit-reached` | Outpost count at cap (`OutpostService.getCountLimit`) |

Tests: `apps/server/src/web/handler/outpost/*.spec.ts`, `apps/server/src/app/command/outpost/*.spec.ts`, `apps/server/src/core/outpost/service.spec.ts`.

## Background jobs

| Queue | Command |
| --- | --- |
| `outpost.resources.gather` | `progressGatherAllPermanentOutposts` |

Boot: `ensureOutpostResourcesGatherScheduled` in `index.ts`. Gather success emits `outpost:resources-gathered`; outpost deletion emits `outpost:deleted` (see event bus).

## Domain

- `OutpostService.shouldBuildTemporaryOutpost` when neither city nor outpost exists on cell.
- `OutpostService.getCountLimit({ expansion_level })` = `OUTPOST_COUNT_LIMIT` (15) + `expansion_level` × `OUTPOST_EXPANSION_PER_LEVEL` (5); `expansion_level` is the player’s `outpost_expansion` technology level (`AppService.getOutpostExpansionLevel`).
- `OutpostService.isLimitReached` compares owned outpost count to that limit (list query `count_limit`, base movement finish, system AI snapshot `outpost_limit_reached`).

## Web UI

`apps/web/src/modules/outpost/` — dashboard, hooks, `ws-listener` for created/deleted/gather events. Since [`042`](../042-city-dashboard/spec.md) the outpost home `/outpost/$outpostId` is a reduced dashboard (`outpost/dashboard/`): incoming-attack alert, « Stocks et production », « Statut » (« Rendre permanent », settle form), « Garnison » (strategy, stationed units) and « Mouvements ». World map (`apps/web/src/modules/map/`, rebuilt by [`044`](../044-world-map-revamp/spec.md)) shows every outpost from `GET /world/markers` (diamond for permanent, hollow diamond for temporary, colour by relation). Its cell menu offers « Établir un avant-poste » (`base` to an explored empty cell, opening the send wizard) disabled with « Limite d'avant-postes atteinte » at the outpost cap, and on an own outpost « Fonder une ville », a link to the outpost dashboard's settle form.

## API client

`packages/api-client/src/endpoints/outpost/`.

## World generation ([`055`](../055-world-generation/spec.md))

Outposts and temporary camps cannot stand on sea, lakes or peaks (`outpost:terrain-not-allowed`, checked when the `base` movement is created and again on arrival); cities cannot be founded on those terrains nor on mountains and drowned cities (`city:terrain-not-livable`). The map cell menu greys out the actions with the reason.

## Terraforming ([`060`](../060-terraforming/spec.md))

A permanent outpost can be improved for **plastic and mushroom** only (`deep_drill`, `mycelium_beds`): `POST /outpost/:outpost_id/terraform` sends the run's materials from an own city in a `terraform` movement (carriers picked from that city's free garrison, biggest first; tier gated by its station level); the work starts on arrival (`terraform_work`, one per outpost), a draw on the outpost pauses it (`POST …/terraform/resume`), a capture cancels it, `DELETE` stops it (materials lost). Improvements belong to the cell: a later outpost or city on it keeps them. Gathering reads the effective coefficients through the cell repository. Temporary outposts answer `terraform:outpost-temporary`.

## Abandon ([`058`](../058-smarter-ai-players/spec.md))

Every player may give up an outpost: `POST /outpost/:outpost_id/abandon` (`abandonOutpost`). The troops on it start home to the nearest own city (a `base` return trip, listed under « Retours »; without a city they are lost), the stock is lost (the cell stock restarts at zero), its resource routes end like those of a lost outpost (061), the row is deleted and the cell is free (`outpost:deleted` is emitted). Refused with `outpost:abandon-blocked` while a battle runs on it, own troops travel to it or an improvement (060) is under way there; `outpost:not-owner` for another player. The outpost dashboard's « Statut » card has « Abandonner l'avant-poste » behind a confirmation. The AI uses the same command (058 §2).

## The outpost loop (early game)

Any unit can establish an outpost (a scout at cloning factory 1 will do). Made permanent, it gathers through the cultivators and salvagers stationed on it, unlocked at **cloning factory 2**; the harvest stays in the outpost stock until carriers, unlocked at **cloning factory 3**, bring it home (by hand or with a route, [`061`](../061-resource-routes/spec.md)). `outpost_logistics` (more outpost storage) needs research lab 3 and cloning factory 2; `outpost_expansion` still needs `outpost_logistics` 1. The Guide teaches the loop in this order ([`052`](../052-quests-and-achievements/spec.md#early-game-rebalance-the-outpost-loop)): « Un avant-poste » → « Faire travailler l'avant-poste » → « Transporteurs » → « Ravitailler la ville ». Making an outpost permanent and a `base` arrival that joins an existing outpost ask for an objective evaluation (`ObjectiveRecorder.notify`).

## Evidence index

| Area | Paths |
| --- | --- |
| Core | `apps/server/src/core/outpost/` |
| Commands | `apps/server/src/app/command/outpost/` |
| Queries | `apps/server/src/app/query/outpost/` |
| Jobs | `apps/server/src/adapter/job-queue/outpost/gather.ts` |
| HTTP | `apps/server/src/web/handler/outpost/` |

## Territory (slice 065)

Temporary camps claim no territory, not even their own cell. « Rendre permanent » starts the claim (radius 1, `outpost.claimed_since` set then, free cells only) and is refused with `territory:cell-claimed` when the camp's cell belongs to another player; abandoning a permanent outpost hands its cells to the next settlement covering them or frees them. The cell menu greys out « Établir un avant-poste » with « Territoire de [TAG] Joueur ». See [`065`](../065-territory/spec.md).
