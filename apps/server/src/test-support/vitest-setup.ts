import { beforeEach } from 'vitest'
import { setRootDatabase } from '#adapter/database/context'
import type { DB } from '#adapter/database/types'
import { Factory } from '#app/factory'
import { wireServer } from '../wiring'
import type { ObjectiveRecorder } from '#app/port/objective-recorder'
import { NeutralRelicPort } from '#app/test-support/neutral/relic'
import { OpenGroundRoutePort } from '#app/test-support/neutral/open-route'
import { NeutralGuildPort } from '#app/test-support/neutral/guild'
import { NeutralResourceRoutePort } from '#app/test-support/neutral/resource-route'
import { NeutralTerraformPort } from '#app/test-support/neutral/terraform'
import { NeutralFogPort } from '#app/test-support/neutral/fog'
import { NeutralTerritoryPort } from '#app/test-support/neutral/territory'
import { NeutralFieldPort } from '#app/test-support/neutral/field'
import { NeutralOccupationPort } from '#app/test-support/neutral/occupation'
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

// Slice 073: the same composition root as the server; the hooks below then bind the neutral ports.
wireServer()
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
