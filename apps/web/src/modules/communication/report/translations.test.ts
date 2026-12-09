import { describe, expect, it } from 'vitest'
import { ReportType } from '@eoneom/api-client'
import {
  battleResultLabel,
  formatCombatModifiers,
  ReportOutcomeLabels,
  ReportTypeLabels,
} from '#communication/report/translations'

describe('battleResultLabel', () => {
  it('returns French labels', () => {
    expect(battleResultLabel({ perspective: 'attacker', winner: 'attacker' })).toBe('Victoire')
    expect(battleResultLabel({ perspective: 'attacker', winner: 'defender' })).toBe('Défaite')
    expect(battleResultLabel({ perspective: 'defender', winner: 'draw' })).toBe('Égalité')
  })
})

describe('formatCombatModifiers', () => {
  it('formats attack and life bonuses in French', () => {
    expect(formatCombatModifiers({ attack: 1.09, life: 1.06 })).toBe('+9 % attaque, +6 % vie')
  })

  it('omits neutral modifiers', () => {
    expect(formatCombatModifiers({ attack: 1, life: 1.03 })).toBe('+3 % vie')
    expect(formatCombatModifiers({ attack: 1, life: 1 })).toBeNull()
    expect(formatCombatModifiers(undefined)).toBeNull()
  })
})

describe('report labels (slice 075 §3.1)', () => {
  it('names each type by what happened', () => {
    expect(ReportTypeLabels[ReportType.BASE]).toBe('Arrivée de troupes')
    expect(ReportTypeLabels[ReportType.REBASE]).toBe('Installation impossible')
    expect(ReportTypeLabels[ReportType.SPY_DETECTED]).toBe('Espion ennemi repoussé')
    expect(ReportTypeLabels[ReportType.EXPEDITION]).toBe('Expédition')
    expect(ReportTypeLabels[ReportType.INTERCEPTION]).toBe('Interception manquée')
  })

  it('words every outcome', () => {
    expect(ReportOutcomeLabels).toEqual({ victory: 'Victoire', defeat: 'Défaite', draw: 'Indécis', success: 'Réussi', failure: 'Échec', cancelled: 'Annulé' })
  })
})
