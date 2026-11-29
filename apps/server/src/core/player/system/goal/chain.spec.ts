import assert from 'assert'
import { BuildingCode } from '#core/building/constant/code'
import {
  chainItemLabel,
  isChainItemStartable,
  isTroopUnlocked,
  requirementChain,
} from '#core/player/system/goal/chain'
import { TechnologyCode } from '#core/technology/constant/code'
import { TroopCode } from '#core/troop/constant/code'

describe('requirement chains (slice 058 §1)', () => {
  it('expands the founder from cloning factory 2 into one step per level, 3 to 9', () => {
    const chain = requirementChain({
      kind: 'troop',
      code: TroopCode.ASSEMBLER,
    }, {
      building: { [BuildingCode.CLONING_FACTORY]: 2 },
      technology: { [TechnologyCode.ARCHITECTURE]: 2 },
    })

    assert.deepStrictEqual(chain.map(chainItemLabel), [
      3,
      4,
      5,
      6,
      7,
      8,
      9,
    ].map(level => `[b:${BuildingCode.CLONING_FACTORY}] ${level}`))
  })

  it('puts the requirements first: architecture 2 (and its research lab levels) before the cloning factory', () => {
    const chain = requirementChain({
      kind: 'troop',
      code: TroopCode.HARVESTER,
    }, {
      building: {},
      technology: {},
    })

    assert.deepStrictEqual(chain.map(chainItemLabel), [
      `[b:${BuildingCode.RESEARCH_LAB}] 1`,
      `[t:${TechnologyCode.ARCHITECTURE}] 1`,
      `[b:${BuildingCode.RESEARCH_LAB}] 2`,
      `[t:${TechnologyCode.ARCHITECTURE}] 2`,
      `[b:${BuildingCode.CLONING_FACTORY}] 1`,
      `[b:${BuildingCode.CLONING_FACTORY}] 2`,
    ])
  })

  it('includes technology prerequisites with the research lab offset of each level', () => {
    const chain = requirementChain({
      kind: 'technology',
      code: TechnologyCode.OUTPOST_EXPANSION,
      level: 1,
    }, {
      building: {
        [BuildingCode.RESEARCH_LAB]: 3,
        [BuildingCode.CLONING_FACTORY]: 2,
      },
      technology: { [TechnologyCode.ARCHITECTURE]: 2 },
    })

    assert.deepStrictEqual(chain.map(chainItemLabel), [
      `[b:${BuildingCode.RESEARCH_LAB}] 4`,
      `[t:${TechnologyCode.OUTPOST_LOGISTICS}] 1`,
      `[t:${TechnologyCode.OUTPOST_EXPANSION}] 1`,
    ])
  })

  it('raises the cloning factory to 2 before outpost logistics', () => {
    const chain = requirementChain({
      kind: 'technology',
      code: TechnologyCode.OUTPOST_LOGISTICS,
      level: 1,
    }, {
      building: { [BuildingCode.RESEARCH_LAB]: 4 },
      technology: {},
    })

    assert.deepStrictEqual(chain.map(chainItemLabel), [
      `[t:${TechnologyCode.ARCHITECTURE}] 1`,
      `[t:${TechnologyCode.ARCHITECTURE}] 2`,
      `[b:${BuildingCode.CLONING_FACTORY}] 1`,
      `[b:${BuildingCode.CLONING_FACTORY}] 2`,
      `[t:${TechnologyCode.OUTPOST_LOGISTICS}] 1`,
    ])
  })

  it('is empty once the target is met', () => {
    assert.deepStrictEqual(requirementChain({
      kind: 'building',
      code: BuildingCode.CLONING_FACTORY,
      level: 3,
    }, {
      building: { [BuildingCode.CLONING_FACTORY]: 3 },
      technology: { [TechnologyCode.ARCHITECTURE]: 2 },
    }), [])
  })

  it('tells which levels can start now and which troops are unlocked', () => {
    const levels = {
      building: { [BuildingCode.CLONING_FACTORY]: 2 },
      technology: { [TechnologyCode.ARCHITECTURE]: 1 },
    }

    assert.strictEqual(isChainItemStartable({
      kind: 'building',
      code: BuildingCode.CLONING_FACTORY,
      level: 3,
    }, levels), false)
    assert.strictEqual(isChainItemStartable({
      kind: 'building',
      code: BuildingCode.RECYCLING_PLANT,
      level: 5,
    }, levels), true)
    // Gatherers open at cloning factory 2, carriers at 3.
    assert.strictEqual(isTroopUnlocked(TroopCode.HARVESTER, levels), true)
    assert.strictEqual(isTroopUnlocked(TroopCode.HAULER, levels), false)
    assert.strictEqual(isTroopUnlocked(TroopCode.SEEKER, levels), true)
  })
})
