import { Factory } from '#adapter/factory'
import { onTerraformSettlementBattle } from '#app/command/terraform/hooks'
import type { TerraformPort } from '#app/port/terraform'
import { TerraformService } from '#core/terraform/service'
import type { CellImprovement } from '#core/terraform/type'

/** Terraforming of slice 060, as earlier slices see it. */
export class EngineTerraformPort implements TerraformPort {
  async cellImprovement({ cell_id }: { cell_id: string }): Promise<CellImprovement | null> {
    const improvement = await Factory.getRepository().cell.getImprovement(cell_id)
    return TerraformService.hasImprovement(improvement) ? improvement : null
  }

  async onSettlementBattle(args: Parameters<TerraformPort['onSettlementBattle']>[0]): Promise<void> {
    return onTerraformSettlementBattle(args)
  }
}
