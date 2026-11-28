import { currentTransactionScope } from '#adapter/database/context'
import { Factory } from '#adapter/factory'
import { ObjectiveRecorder } from '#app/port/objective-recorder'
import { AppEvent } from '#core/events'
import {
  BattleCounterCode,
  CounterCode,
  StoredCounterCode
} from '#core/objective/counter'

type PendingDeltas = Map<string, Map<CounterCode, number>>

/**
 * `ObjectiveRecorder` on `player_counter` (slice 052). The deltas of one transaction are buffered per player and
 * emitted once per player as `objective:progressed` after the commit (`Factory.afterCommit`); a rollback drops them
 * with the transaction, so a retried command never counts twice.
 */
export class TransactionalObjectiveRecorder implements ObjectiveRecorder {
  /** `player.system_controlled` never changes (slice 016): one lookup per player id. */
  private readonly system_players = new Map<string, boolean>()
  private readonly pending = new WeakMap<object, PendingDeltas>()

  async count({
    player_id,
    counter,
    delta = 1,
  }: { player_id: string, counter: StoredCounterCode, delta?: number }): Promise<void> {
    const amount = Math.floor(delta)
    if (!Number.isFinite(amount) || amount <= 0 || await this.isSystemPlayer(player_id)) {
      return
    }
    await Factory.getRepository().player_counter.add({
      player_id,
      code: counter,
      delta: amount,
    })
    this.buffer(player_id, [
      {
        counter,
        delta: amount,
      },
    ])
  }

  async notify({
    player_id,
    deltas,
  }: { player_id: string, deltas: { counter: BattleCounterCode, delta: number }[] }): Promise<void> {
    if (await this.isSystemPlayer(player_id)) {
      return
    }
    this.buffer(player_id, deltas.filter(entry => Number.isFinite(entry.delta) && entry.delta > 0))
  }

  private buffer(player_id: string, deltas: { counter: CounterCode, delta: number }[]): void {
    const scope = currentTransactionScope()
    if (!scope) {
      this.emit(player_id, new Map(deltas.map(entry => [
        entry.counter,
        entry.delta,
      ])))
      return
    }

    let players = this.pending.get(scope)
    if (!players) {
      players = new Map()
      this.pending.set(scope, players)
      const flushed = players
      Factory.afterCommit(() => {
        for (const [
          id,
          counters 
        ] of flushed) {
          this.emit(id, counters)
        }
      })
    }
    const counters = players.get(player_id) ?? new Map<CounterCode, number>()
    for (const entry of deltas) {
      counters.set(entry.counter, (counters.get(entry.counter) ?? 0) + entry.delta)
    }
    players.set(player_id, counters)
  }

  private emit(player_id: string, counters: Map<CounterCode, number>): void {
    Factory.getEventBus().emit(AppEvent.ObjectiveProgressed, {
      player_id,
      deltas: [ ...counters.entries() ].map(([
        counter,
        delta 
      ]) => ({
        counter,
        delta,
      })),
    })
  }

  private async isSystemPlayer(player_id: string): Promise<boolean> {
    const known = this.system_players.get(player_id)
    if (known !== undefined) {
      return known
    }
    const player = await Factory.getRepository().player.get(player_id)
    this.system_players.set(player_id, player.system_controlled)
    return player.system_controlled
  }
}
