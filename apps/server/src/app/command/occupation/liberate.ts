import { Factory } from '#adapter/factory'
import { fightRevolt } from '#app/command/occupation/revolt'
import { createTripHome } from '#app/command/troop/movement/shared'
import { runCommand } from '#command/run'
import { CombatStrategy } from '#core/combat/value/combat-strategy'

/**
 * A liberation attack arrives (§5.4): the battle is a revolt in the same transaction, the arriving army fighting with
 * the militia and the hidden units, with its own strategy; the revolt cooldown does not apply. An occupation that ended
 * in the meantime leaves nothing to liberate: the army turns back home.
 */
export async function liberateOccupiedPlace({
  movement_id,
  occupation_id,
  at,
}: {
  movement_id: string
  occupation_id: string
  at: number
}): Promise<void> {
  await runCommand('occupation:liberate', async () => {
    const repository = Factory.getRepository()
    const occupation = await repository.occupation.findByIdForUpdate(occupation_id)
    const movement = await repository.movement.getById(movement_id)
    const troops = await repository.troop.listByMovement({ movement_id })
    if (!occupation || occupation.ended_at !== null) {
      await repository.movement.delete(movement.id)
      await createTripHome({
        player_id: movement.player_id,
        from: movement.destination,
        home: movement.origin,
        troops: troops.filter(troop => troop.count > 0),
        start_at: at,
        resources: movement.resources,
        schedule: 'always',
      })
      return
    }
    await fightRevolt({
      occupation,
      strategy: movement.combat_strategy ?? CombatStrategy.BALANCED,
      liberation: {
        movement,
        troops,
      },
      at,
    })
  })
}
