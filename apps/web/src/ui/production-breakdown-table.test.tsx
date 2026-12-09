import React from 'react'
import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { formatTechnologyBonus, ProductionBreakdownTable, productionWorldEventText, type ProductionBreakdownRow } from './production-breakdown-table'

const rows: ProductionBreakdownRow[] = [
  { resource: 'plastic', base: 0.5, terrain: 1.2, faction: 0.9, technology: 1.15, current: 0.62 },
  { resource: 'water', base: 0.1, terrain: 1, current: 0.1 },
]

describe('ProductionBreakdownTable', () => {
  it('shows base, terrain, faction, techno, energy and current per hour', () => {
    render(<ProductionBreakdownTable rows={rows} energyRatio={1} />)

    const plastic = screen.getByRole('rowheader', { name: 'Plastique' }).closest('tr') as HTMLElement
    expect(within(plastic).getAllByRole('cell').map(cell => cell.textContent)).toEqual([
      '1,8\u202fk', '×1.2', '-10 %', '+15 %', '100 %', '2,2\u202fk',
    ])
    const water = screen.getByRole('rowheader', { name: 'Eau pure' }).closest('tr') as HTMLElement
    expect(within(water).getAllByRole('cell').map(cell => cell.textContent)).toEqual([
      '360', '×1', '—', '—', '100 %', '360',
    ])
    expect(screen.getByText(/Actuelle = base × terrain × faction × techno × énergie/)).toBeInTheDocument()
    expect(screen.queryByText(/Production réduite/)).not.toBeInTheDocument()
  })

  it('flags an energy shortage', () => {
    render(<ProductionBreakdownTable rows={rows} energyRatio={0.8} />)

    expect(screen.getAllByText('80 %')[0]).toHaveClass('text-danger')
    expect(screen.getByText('Production réduite à 80 % par manque d\'énergie.')).toHaveClass('text-danger')
  })

  it('drops the energy column without a ratio (outposts)', () => {
    render(<ProductionBreakdownTable rows={rows} />)

    expect(screen.queryByRole('columnheader', { name: 'Énergie' })).not.toBeInTheDocument()
  })
})

describe('formatTechnologyBonus', () => {
  it('formats a multiplier as a percent bonus', () => {
    expect(formatTechnologyBonus(1.05)).toBe('+5 %')
    expect(formatTechnologyBonus(1.2)).toBe('+20 %')
    expect(formatTechnologyBonus(0.9)).toBe('-10 %')
    expect(formatTechnologyBonus(1)).toBe('—')
  })
})

describe('world event lines of the breakdown (slice 076)', () => {
  it('names the storm with its Coupole, and every Embellie with its effects', () => {
    const flat = (text: string) => text.replace(/\u00a0/g, ' ')
    const all = { plastic: 0.78, mushroom: 0.78, plasma: 0.78, water: 0.78 }
    expect(flat(productionWorldEventText({ code: 'radioactive_storm', multipliers: all, dome_level: 2 }))).toBe('Tempête radioactive −22 % (Coupole antiradiations niv. 2)')
    expect(flat(productionWorldEventText({ code: 'radioactive_storm', multipliers: { plastic: 0.7, mushroom: 0.7, plasma: 0.7, water: 0.7 } }))).toBe('Tempête radioactive −30 %')
    expect(flat(productionWorldEventText({ code: 'fertile_rain', multipliers: { mushroom: 1.4, water: 1.2 } }))).toBe('Pluie fertile : champignons +40 %, eau pure +20 %')
    expect(flat(productionWorldEventText({ code: 'clear_sky', multipliers: { plasma: 1.4 }, solar_multiplier: 1.5 }))).toBe('Ciel dégagé : plasma +40 %')
  })

  it('lists the lines under the table, the storm in danger', () => {
    render(<ProductionBreakdownTable rows={rows} energyRatio={1} worldEvents={[
      { code: 'radioactive_storm', multipliers: { plastic: 0.78, mushroom: 0.78, plasma: 0.78, water: 0.78 }, dome_level: 2 },
      { code: 'tailwind', multipliers: { plastic: 1.25 } },
    ]} />)
    expect(screen.getByText(/^Tempête radioactive/)).toHaveClass('text-danger')
    expect(screen.getByText(/^Vent porteur : plastique/)).toHaveClass('text-terminal')
  })
})
