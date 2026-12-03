import { beforeEach } from 'vitest'
import { setRootDatabase } from '#adapter/database/context'
import type { DB } from '#adapter/database/types'
import { Factory } from '#adapter/factory'
import type { ObjectiveRecorder } from '#app/port/objective-recorder'
import { NeutralRelicPort } from '#adapter/relic/neutral'
import { OpenGroundRoutePort } from '#adapter/world/open-route'
import { NeutralGuildPort } from '#adapter/guild/neutral'
import { NeutralResourceRoutePort } from '#adapter/resource-route/neutral'
import { NeutralTerraformPort } from '#adapter/terraform/neutral'
import { NeutralFogPort } from '#adapter/fog/neutral'
import { NeutralTerritoryPort } from '#adapter/territory/neutral'
import { NeutralFieldPort } from '#adapter/field/neutral'
import { NeutralOccupationPort } from '#adapter/occupation/neutral'
import type { Kysely } from 'kysely'

function createFakeDatabase(): Kysely<DB> {
  const db = {
    transaction() {
      return {
        execute: async <T>(fn: (trx: typeof db) => Promise<T>): Promise<T> => fn(db),
      }
    },
  }

  return db as unknown as Kysely<DB>
}

/** Commands count facts for slice 052; specs that do not test it get a recorder that does nothing. */
const noopObjectiveRecorder = (): ObjectiveRecorder => ({
  count: async () => undefined,
  notify: async () => undefined,
})

setRootDatabase(createFakeDatabase())

beforeEach(() => {
  setRootDatabase(createFakeDatabase())
  Factory.setObjectiveRecorder(noopObjectiveRecorder())
  // Slice 050: no relic anywhere unless a spec binds the engine (or its own port).
  Factory.setRelicPort(new NeutralRelicPort())
  // Slice 055: open plain everywhere unless a spec binds the terrain route port.
  Factory.setRoutePort(new OpenGroundRoutePort())
  // Slice 056: no guild anywhere unless a spec binds the engine.
  Factory.setGuildPort(new NeutralGuildPort())
  // Slice 061: no resource route anywhere unless a spec binds the engine.
  Factory.setResourceRoutePort(new NeutralResourceRoutePort())
  // Slice 060: no terraforming anywhere unless a spec binds the engine.
  Factory.setTerraformPort(new NeutralTerraformPort())
  // Slice 064: no fog anywhere unless a spec binds the engine.
  Factory.setFogPort(new NeutralFogPort())
  // Slice 065: no territory anywhere unless a spec binds the engine.
  Factory.setTerritoryPort(new NeutralTerritoryPort())
  // Slice 068: no encounter, no post from battles unless a spec binds the engine.
  Factory.setFieldPort(new NeutralFieldPort())
  // Slice 070: no militia, no occupation unless a spec binds the engine.
  Factory.setOccupationPort(new NeutralOccupationPort())
})
