import type { TerraformPort } from '#app/port/terraform'
import type { CellImprovement } from '#core/terraform/type'

/** No terraforming anywhere (specs that do not test slice 060). */
export class NeutralTerraformPort implements TerraformPort {
  async cellImprovement(): Promise<CellImprovement | null> {
    return null
  }

  async onSettlementBattle(): Promise<void> {
    return undefined
  }
}
