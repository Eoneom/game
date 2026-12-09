/**
 * Headless simulation of the AI empires (slice 058 « Simulation »):
 *   AI_SIM_DATABASE_URL=postgres://eoneom:eoneom@localhost:5432/eoneom_058_sim yarn workspace @eoneom/server ai:simulate
 * Options (environment): AI_SIM_DAYS (game days, 7), GAME_TIME_SCALE (20), AI_SIM_TICK_GAME_MINUTES (one AI tick every
 * 5 game minutes), WORLD_SEED, AI_SIM_HUMAN=1 (signs up one passive human).
 *
 * Runs on an empty scratch database (refuses the shared `eoneom` one): migrates, generates a world, creates Alpha and
 * Harrow, then plays the given number of game days on a virtual clock. Every job (upgrades, research, recruitment,
 * movements, battles) runs at its exact time through the same commands as the server; gathering runs before each AI
 * tick. Prints a daily summary and checks the slice's expectations: each AI founds ≥ 2 cities, every kept outpost has
 * a gatherer, both build an army, Alpha's outposts are not all on desert, no tick error. Exits 1 when one fails.
 * Slice 077: the troop upkeep runs at each AI tick, charged from the start (no display-only grace), and no AI may enter
 * a Shortage.
 */
const sim_url = process.env.AI_SIM_DATABASE_URL
if (!sim_url) {
  console.error('AI_SIM_DATABASE_URL is required (a scratch database).')
  process.exit(1)
}
const sim_database = decodeURIComponent(new URL(sim_url).pathname.replace(/^\//, ''))
if (!sim_database || sim_database === 'eoneom' || sim_database === 'postgres') {
  console.error(`Refusing to simulate on « ${sim_database} »: use a scratch database.`)
  process.exit(1)
}
process.env.DATABASE_URL = sim_url
process.env.GAME_TIME_SCALE = process.env.GAME_TIME_SCALE ?? '20'
process.env.WORLD_EVENT_SCHEDULER_ENABLED = 'false'

// Virtual clock: `Date.now()` and `new Date()` read it; every duration of the game follows it.
const RealDate = Date
let virtual_now = RealDate.now()
class VirtualDate extends RealDate {
  constructor(...args: ConstructorParameters<DateConstructor> | []) {
    if (args.length === 0) {
      super(virtual_now)
    } else {
      super(...(args as ConstructorParameters<DateConstructor>))
    }
  }

  static now(): number {
    return virtual_now
  }
}
globalThis.Date = VirtualDate as DateConstructor

// Keep the console readable: JSON log lines are counted, not printed.
const real_write = process.stdout.write.bind(process.stdout)
const log_counts = {
  error: 0,
  tick_failed: 0,
}
const error_samples: string[] = []
process.stdout.write = ((chunk: string | Uint8Array, ...rest: unknown[]) => {
  const text = typeof chunk === 'string' ? chunk : Buffer.from(chunk).toString()
  if (text.startsWith('{"level"')) {
    if (text.includes('"level":50')) {
      log_counts.error += 1
      if (text.includes('system player tick failed')) {
        log_counts.tick_failed += 1
      }
      if (error_samples.length < 10) {
        error_samples.push(text.slice(0, 600))
      }
    }
    return true
  }
  return (real_write as (...args: unknown[]) => boolean)(chunk, ...rest)
}) as typeof process.stdout.write

type SimJob = {
  id: number
  type: string
  data: Record<string, unknown>
  execute_at: number
}

const main = async (): Promise<void> => {
  // Slice 073: the composition root first; the in-memory job queue below replaces the wired one.
  const { wireServer } = await import('../src/wiring')
  wireServer()
  const { Factory } = await import('#app/factory')
  const { migrateToLatest } = await import('#adapter/database/migrate')
  const { generateWorld } = await import('#app/command/world/generate')
  const { WorldCellCache } = await import('#app/query/world/world-cells')
  const { ensureSystemPlayers } = await import('#app/command/player/ensure-system')
  const { bootstrapPlayer } = await import('#app/command/player/bootstrap')
  const { AppService } = await import('#app/service')
  const { tickSystemPlayers } = await import('#app/command/player/system/tick')
  const { progressGatherAllCities } = await import('#app/command/city/progress-gather-all')
  const { progressGatherAllPermanentOutposts } = await import('#app/command/outpost/progress-gather-all')
  const { finishBuildingUpgrade } = await import('#app/command/building/finish-upgrade')
  const { finishTechnologyResearch } = await import('#app/command/technology/finish-research')
  const { progressTroopRecruitment } = await import('#app/command/troop/progress-recruit')
  const { progressDefenseBuild } = await import('#app/command/defense/progress-build')
  const { sagaFinishOneMovement } = await import('#app/saga/finish/movement')
  const { advanceCombatRound } = await import('#app/command/combat/advance-round')
  const { tickUpkeep } = await import('#app/command/troop/upkeep-tick')
  const { AppEvent } = await import('#core/events')
  const { BuildingCode } = await import('#core/building/constant/code')
  const { OutpostType } = await import('#core/outpost/constant/type')
  const { Terrain } = await import('#core/world/value/terrain')
  const {
    troop_role, TroopRole 
  } = await import('#core/troop/constant/role')
  const { FactionCode } = await import('#core/faction/constant/code')
  const { armyPower } = await import('#core/player/system/goal/pacing')

  const days = Number(process.env.AI_SIM_DAYS ?? 7)
  const tick_game_minutes = Number(process.env.AI_SIM_TICK_GAME_MINUTES ?? 5)
  const scale = Number(process.env.GAME_TIME_SCALE)
  const game_ms = (game_minutes: number) => game_minutes * 60_000 / scale

  // In-memory job queue: `schedule*` stores, `getPending*` / `cancel*` match on the given fields, the loop runs them.
  const jobs: SimJob[] = []
  let job_id = 0
  const matches = (job: SimJob, type: string, query: Record<string, unknown> | undefined) => job.type === type
    && Object.entries(query ?? {}).every(([
      field,
      value 
    ]) => job.data[field] === value)
  const queue = new Proxy({}, {
    get: (_target, property: string) => {
      if (property === 'then') {
        return undefined
      }
      if (property === 'start' || property === 'stop') {
        return async () => undefined
      }
      if (property.startsWith('ensure')) {
        return async () => null
      }
      if (property.startsWith('schedule')) {
        const type = property.slice('schedule'.length)
        return async (args: Record<string, unknown> & { execute_at: number }) => {
          job_id += 1
          jobs.push({
            id: job_id,
            type,
            data: args,
            execute_at: args.execute_at,
          })
          return String(job_id)
        }
      }
      if (property.startsWith('cancel')) {
        const type = property.slice('cancel'.length)
        return async (query?: Record<string, unknown>) => {
          for (let index = jobs.length - 1; index >= 0; index -= 1) {
            if (matches(jobs[index], type, query)) {
              jobs.splice(index, 1)
            }
          }
        }
      }
      if (property.startsWith('getPending')) {
        const type = property.slice('getPending'.length)
        return async (query?: Record<string, unknown>) => {
          const job = jobs
            .filter(candidate => matches(candidate, type, query))
            .sort((left, right) => left.execute_at - right.execute_at)[0]
          if (!job) {
            return null
          }
          return type === 'RouteCheck'
            ? job.execute_at
            : {
              ...job.data,
              execute_at: job.execute_at,
              job_id: String(job.id),
            }
        }
      }
      return async () => null
    },
  })
  Object.assign(Factory, { jobQueue: queue })

  const ignored = new Map<string, number>()
  const job_errors: string[] = []
  const runJob = async (job: SimJob): Promise<void> => {
    const data = job.data as Record<string, never>
    switch (job.type) {
    case 'BuildingUpgradeFinish':
      return finishBuildingUpgrade({
        ...data,
        upgraded_at: job.execute_at,
      })
    case 'TechnologyResearchFinish':
      return finishTechnologyResearch({
        ...data,
        researched_at: job.execute_at,
      })
    case 'TroopRecruitProgress':
      return progressTroopRecruitment(data)
    case 'DefenseBuildProgress':
      return progressDefenseBuild(data)
    case 'TroopMovementFinish':
      await sagaFinishOneMovement({
        player_id: data.player_id,
        movement_id: data.movement_id,
        arrived_at: job.execute_at,
      })
      return
    case 'CombatRoundAdvance':
      return advanceCombatRound({
        battle_id: data.battle_id,
        round: data.round,
        advanced_at: job.execute_at,
      })
    default:
      ignored.set(job.type, (ignored.get(job.type) ?? 0) + 1)
    }
  }

  const tick_outcomes = {
    error: 0,
    actions: 0,
  }
  const actions_by_kind = new Map<string, number>()
  Factory.getEventBus().on(AppEvent.SystemPlayerActionCommitted, payload => {
    if (payload.outcome === 'error') {
      tick_outcomes.error += 1
      if (error_samples.length < 10) {
        error_samples.push(JSON.stringify(payload.payload))
      }
    }
    for (const action of payload.committed_actions ?? []) {
      tick_outcomes.actions += 1
      const label = `${payload.player_name}:${action.category}`
      actions_by_kind.set(label, (actions_by_kind.get(label) ?? 0) + 1)
    }
  })

  const repository = Factory.getRepository()
  await repository.connect()
  await migrateToLatest()
  try {
    await generateWorld()
  } catch (err) {
    if (!(err instanceof Error) || err.message !== 'world:already-exists') {
      throw err
    }
  }
  WorldCellCache.reset()
  await ensureSystemPlayers()
  if (process.env.AI_SIM_HUMAN === '1') {
    await bootstrapPlayer({
      player_name: 'Simulé',
      city_name: 'Ville simulée',
      faction_code: FactionCode.THE_CONFEDERATION,
      system_controlled: false,
      city_first_cell: await AppService.selectCityFirstCell(),
    })
  }
  const started_real = RealDate.now()
  const start = virtual_now
  const end = start + game_ms(days * 24 * 60)
  const tick_ms = game_ms(tick_game_minutes)

  const summarize = async () => {
    const players = await repository.player.listSystemControlled()
    const lines: string[] = []
    const result: Record<string, {
      cities: number
      outposts: number
      outposts_without_gatherer: number
      desert_outposts: number
      army_power: number
      factory: number
      terrains: Record<string, number>
    }> = {}
    for (const player of players) {
      const cities = await repository.city.list({ player_id: player.id })
      const outposts = await repository.outpost.list({ player_id: player.id })
      const movements = await repository.movement.list({ player_id: player.id })
      const moving = movements.length > 0 ? await repository.troop.listByMovementIds({ movement_ids: movements.map(movement => movement.id) }) : []
      const troops: { code: string, count: number }[] = []
      let factory = 0
      let inductor = 0
      let purifier = 0
      let levels = 0
      for (const city of cities) {
        const buildings = await repository.building.list({ city_id: city.id })
        factory = Math.max(factory, buildings.find(building => building.code === BuildingCode.CLONING_FACTORY)?.level ?? 0)
        inductor = Math.max(inductor, buildings.find(building => building.code === BuildingCode.CENTRAL_INDUCTOR)?.level ?? 0)
        purifier = Math.max(purifier, buildings.find(building => building.code === BuildingCode.WATER_PURIFIER)?.level ?? 0)
        levels += buildings.reduce((sum, building) => sum + building.level, 0)
        troops.push(...(await repository.troop.listInCell({
          cell_id: city.cell_id,
          player_id: player.id,
        })).filter(troop => troop.movement_id === null))
      }
      let without_gatherer = 0
      let desert = 0
      const terrains: Record<string, number> = {}
      for (const outpost of outposts) {
        const cell = await repository.cell.getById(outpost.cell_id)
        terrains[cell.terrain] = (terrains[cell.terrain] ?? 0) + 1
        if (cell.terrain === Terrain.DESERT) {
          desert += 1
        }
        const on_site = (await repository.troop.listInCell({
          cell_id: cell.id,
          player_id: player.id,
        })).filter(troop => troop.movement_id === null)
        troops.push(...on_site)
        const heading = movements
          .filter(movement => movement.destination.x === cell.coordinates.x && movement.destination.y === cell.coordinates.y)
          .flatMap(movement => moving.filter(troop => troop.movement_id === movement.id))
        const gatherers = [
          ...on_site,
          ...heading,
        ].filter(troop => troop.count > 0 && (troop_role[troop.code] === TroopRole.CULTIVATOR || troop_role[troop.code] === TroopRole.SALVAGER))
        if (outpost.type === OutpostType.PERMANENT && gatherers.length === 0) {
          without_gatherer += 1
        }
      }
      troops.push(...moving)
      const by_role = new Map<string, number>()
      for (const troop of troops) {
        const role = troop_role[troop.code as keyof typeof troop_role]
        by_role.set(role, (by_role.get(role) ?? 0) + troop.count)
      }
      const power = armyPower(troops as { code: never, count: number }[])
      const memory = await repository.system_player_memory.get(player.id)
      const orders = await repository.exchange.listOpenByPlayer(player.id)
      result[player.name] = {
        cities: cities.length,
        outposts: outposts.length,
        outposts_without_gatherer: without_gatherer,
        desert_outposts: desert,
        army_power: power,
        factory,
        terrains,
      }
      const permanent = outposts.filter(outpost => outpost.type === OutpostType.PERMANENT).length
      lines.push(`  ${player.name}: cities ${cities.length}, outposts ${outposts.length} (${permanent} permanent, ${without_gatherer} without gatherer), `
        + `cloning factory ${factory}, inductor ${inductor}, purifier ${purifier}, building levels ${levels}, army power ${power}, `
        + `troops ${[ ...by_role.entries() ].map(([
          role,
          count 
        ]) => `${role} ${count}`).join(' / ')}, open orders ${orders.length}`)
      lines.push(`    terrains ${JSON.stringify(terrains)}`)
      const upkeep = await repository.player_upkeep.get(player.id)
      lines.push(`    upkeep ${Math.round(upkeep?.rate_per_hour ?? 0)}/h of ${Math.round(upkeep?.mushroom_production_per_hour ?? 0)}/h, `
        + `shortage ${upkeep?.shortage_since === null || !upkeep ? 'no' : 'yes'} (game hours in shortage so far: ${shortage_hours.get(player.id) ?? 0})`)
      lines.push(`    goals ${memory.goals.filter(goal => goal.status !== 'done').slice(0, 6).map(goal => `${goal.code}[${goal.status}] ${goal.reason}`).join(' | ')}`)
    }
    return {
      lines,
      result,
    }
  }

  // Slice 077: game hours each AI spent in Shortage (sampled at each AI tick).
  const shortage_hours = new Map<string, number>()
  let upkeep_charged_from_start = false
  let tick_index = 0
  let next_day = start + game_ms(24 * 60)
  for (let tick_at = start; tick_at < end; tick_at += tick_ms) {
    for (;;) {
      const due = jobs
        .filter(job => job.execute_at <= tick_at)
        .sort((left, right) => left.execute_at - right.execute_at || left.id - right.id)[0]
      if (!due) {
        break
      }
      jobs.splice(jobs.indexOf(due), 1)
      virtual_now = Math.max(virtual_now, due.execute_at)
      try {
        await runJob(due)
      } catch (err) {
        if (job_errors.length < 20) {
          job_errors.push(`${due.type}: ${err instanceof Error ? err.message : String(err)}`)
        }
      }
    }
    virtual_now = tick_at
    await progressGatherAllCities()
    await progressGatherAllPermanentOutposts()
    await tickUpkeep({ at: tick_at })
    const upkeep_rows = await repository.player_upkeep.listAll()
    for (const row of upkeep_rows) {
      if (!upkeep_charged_from_start) {
        await repository.player_upkeep.save({
          ...row,
          charge_from: start,
        })
      }
      if (row.shortage_since !== null) {
        shortage_hours.set(row.player_id, (shortage_hours.get(row.player_id) ?? 0) + tick_game_minutes / 60)
      }
    }
    upkeep_charged_from_start = true
    await tickSystemPlayers({ tick_index })
    tick_index += 1
    if (tick_at >= next_day) {
      const day = Math.round((tick_at - start) / game_ms(24 * 60))
      const { lines } = await summarize()
      console.log(`Day ${day} (tick ${tick_index}, ${Math.round((RealDate.now() - started_real) / 1000)} s real):`)
      console.log(lines.join('\n'))
      next_day += game_ms(24 * 60)
    }
  }

  const {
    lines, result 
  } = await summarize()
  console.log(`\nEnd of simulation: ${days} game days, ${tick_index} AI ticks, scale ${scale}, ${Math.round((RealDate.now() - started_real) / 1000)} s real.`)
  console.log(lines.join('\n'))
  console.log(`Committed actions: ${tick_outcomes.actions}; by kind: ${JSON.stringify(Object.fromEntries(actions_by_kind))}`)
  console.log(`Tick errors: ${tick_outcomes.error} (log: ${log_counts.tick_failed}), error logs: ${log_counts.error}, job errors: ${job_errors.length}`)
  if (job_errors.length > 0) {
    console.log(`  job errors: ${job_errors.join(' · ')}`)
  }
  if (error_samples.length > 0) {
    console.log(`  error samples:\n    ${error_samples.join('\n    ')}`)
  }
  console.log(`Ignored jobs: ${JSON.stringify(Object.fromEntries(ignored))}`)

  const checks: [string, boolean][] = []
  for (const [
    name,
    entry,
  ] of Object.entries(result)) {
    checks.push([
      `${name} founds ≥ 2 cities (${entry.cities})`,
      entry.cities >= 2 
    ])
    checks.push([
      `${name}: every kept outpost has a gatherer (${entry.outposts_without_gatherer} without)`,
      entry.outposts_without_gatherer === 0 
    ])
    checks.push([
      `${name} builds an army (power ${entry.army_power})`,
      entry.army_power > 0 
    ])
  }
  for (const player of await repository.player.listSystemControlled()) {
    const hours = shortage_hours.get(player.id) ?? 0
    checks.push([
      `${player.name} is never in Shortage (${hours} game hours)`,
      hours === 0,
    ])
  }
  const alpha = result.Alpha
  checks.push([
    `Alpha's outposts are not all on desert (${alpha?.desert_outposts}/${alpha?.outposts})`,
    Boolean(alpha && (alpha.outposts === 0 || alpha.desert_outposts < alpha.outposts)) 
  ])
  checks.push([
    `no tick error (${tick_outcomes.error})`,
    tick_outcomes.error === 0 && log_counts.tick_failed === 0 
  ])
  console.log('\nChecks:')
  for (const [
    label,
    ok,
  ] of checks) {
    console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${label}`)
  }
  process.exit(checks.every(([
    , ok 
  ]) => ok) ? 0 : 1)
}

main().catch((error: unknown) => {
  console.error(error)
  process.exit(1)
})
