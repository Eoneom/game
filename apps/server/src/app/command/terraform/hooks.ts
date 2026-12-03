import { Factory } from '#adapter/factory'
import type { TerraformPort } from '#app/port/terraform'

/**
 * After a battle on a settlement (§3): a battle the outpost did not win pauses its work. Settlements never change hands
 * (slice 070): an occupation pauses the work at its start and the city project waits it out.
 */
export async function onTerraformSettlementBattle({
  target,
  defender_held,
  at,
}: Parameters<TerraformPort['onSettlementBattle']>[0]): Promise<void> {
  if (target.kind === 'city') {
    return
  }
  const repository = Factory.getRepository()
  const work = await repository.terraform.findWorkByOutpost(target.id)
  if (!work || work.status === 'convoy') {
    return
  }
  if (!defender_held && work.status === 'working') {
    await repository.terraform.saveWork({
      ...work,
      status: 'paused',
      remaining_ms: Math.max(0, (work.finish_at ?? at) - at),
      finish_at: null,
    })
  }
}
