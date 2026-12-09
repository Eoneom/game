import { vi } from 'vitest'
import type { Repository } from '#app/port/repository/generic'
import type { MushroomDebit } from '#app/port/repository/resource-stock'
import type { PlayerUpkeepReading } from '#app/service/upkeep'
import { OccupationWorld } from '#app/test-support/occupation-world'
import type { CityEntity } from '#core/city/entity'
import type { TroopCode } from '#core/troop/constant/code'
import {
  type PlayerUpkeepState,
  upkeepShares,
} from '#core/troop/upkeep'
import type { ReportUpkeepMetadata } from '#core/troop/view'
import type { Coordinates } from '#core/world/value/coordinates'
import type { Resource } from '#shared/resource'

/** One city of a reading: its mushroom production per game hour and stock. */
export interface UpkeepCitySetup {
  city_id: string
  production_per_hour: number
  mushroom: number
}

/**
 * Slice 077: the occupation world with the upkeep rows, the `upkeep` reports, the mushroom debits, battle cells, Order
 * reservations and wreckage, plus readings built by hand (the `readUpkeep` of a spec).
 */
export class UpkeepWorld extends OccupationWorld {
  upkeep_rows = new Map<string, PlayerUpkeepState>()
  upkeep_reports: { report_id: string, metadata: ReportUpkeepMetadata }[] = []
  debits: MushroomDebit[][] = []
  battle_cells: string[] = []
  reserved = new Map<string, number>()
  wreckage_added: { cell_id: string, amounts: Partial<Resource> }[] = []

  /** A reading of `player_id`: upkeep `rate` per game hour over `cities`. */
  reading({
    player_id,
    rate,
    raw = rate,
    cities,
  }: {
    player_id: string
    rate: number
    raw?: number
    cities: UpkeepCitySetup[]
  }): PlayerUpkeepReading {
    const entries = cities.map(setup => {
      const row = this.cities.find(city => city.id === setup.city_id)
      if (!row) {
        throw new Error(`no city ${setup.city_id}`)
      }
      return {
        city: { ...row } as unknown as CityEntity,
        production_per_hour: setup.production_per_hour,
        stock: {
          id: `stock-${row.cell_id}`,
          mushroom: setup.mushroom,
        },
        refectory_level: 0,
      }
    })
    const production_per_hour = entries.reduce((sum, entry) => sum + entry.production_per_hour, 0)
    return {
      player_id,
      stacks: [],
      levels: {
        rationing_level: 0,
        field_rations_level: 0,
      },
      rates: {
        total: rate,
        en_ville: rate,
        en_campagne: 0,
        raw,
      },
      cities: entries,
      production_per_hour,
      shares: upkeepShares(entries.map(entry => ({
        city_id: entry.city.id,
        production: entry.production_per_hour,
        stock: entry.stock.mushroom,
      })), rate),
    }
  }

  /** A pending Order reservation of `count` units of `code` on `coordinates`. */
  reserve(coordinates: Coordinates, code: TroopCode, count: number): void {
    this.reserved.set(`${this.cellAt(coordinates).id}:${code}`, count)
  }

  protected buildRepository(): Repository {
    const base = super.buildRepository() as unknown as Record<string, Record<string, unknown>>
    return {
      ...base,
      player_upkeep: {
        get: vi.fn(async (player_id: string) => this.upkeep_rows.get(player_id) ?? null),
        listAll: vi.fn(async () => [ ...this.upkeep_rows.values() ]),
        save: vi.fn(async (state: PlayerUpkeepState) => {
          this.upkeep_rows.set(state.player_id, structuredClone(state))
        }),
        listStationed: vi.fn(async (player_id: string) => [ ...this.troops.values() ]
          .filter(troop => troop.player_id === player_id && troop.movement_id === null && troop.cell_id !== null && troop.count > 0)),
        listBattleCellIds: vi.fn(async () => this.battle_cells),
        saveReport: vi.fn(async (entry: { report_id: string, metadata: ReportUpkeepMetadata }) => {
          this.upkeep_reports.push(entry)
        }),
        getReport: vi.fn(async (report_id: string) => this.upkeep_reports.find(entry => entry.report_id === report_id)?.metadata ?? null),
      },
      resource_stock: {
        ...base.resource_stock,
        debitMushroom: vi.fn(async (debits: MushroomDebit[]) => {
          this.debits.push(debits)
        }),
      },
      cell: {
        ...base.cell,
        listByIds: vi.fn(async (ids: string[]) => ids.map(cell_id => this.cellById(cell_id))),
      },
      exchange: {
        listReservedInCell: vi.fn(async ({ cell_id }: { cell_id: string }) => [ ...this.reserved ]
          .filter(([ entry ]) => entry.startsWith(`${cell_id}:`))
          .map(([
            entry,
            count,
          ]) => ({
            troop_code: entry.split(':')[1],
            count,
          }))),
      },
      cell_wreckage: {
        add: vi.fn(async (entry: { cell_id: string, amounts: Partial<Resource> }) => {
          this.wreckage_added.push(entry)
        }),
      },
    } as unknown as Repository
  }
}
