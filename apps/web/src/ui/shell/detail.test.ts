import { describe, expect, it } from 'vitest'
import { MovementAction } from '@eoneom/api-client'

import {
  cellDetailId,
  detailIdOf,
  formatDetail,
  parseCellId,
  parseSendId,
  readDetail,
  sendDetailId,
  validateDetail,
} from '#ui/shell/detail'

describe('detail panel param (slice 057)', () => {
  it('reads and writes kind:id', () => {
    expect(readDetail('building:solar_panel')).toEqual({ kind: 'building', id: 'solar_panel' })
    expect(readDetail('report:5c7f0a1e-2b6d-4c1e-9a0f-1b2c3d4e5f60')).toEqual({ kind: 'report', id: '5c7f0a1e-2b6d-4c1e-9a0f-1b2c3d4e5f60' })
    expect(readDetail('targets')).toEqual({ kind: 'targets', id: '' })
    expect(formatDetail('movement', 'm1')).toBe('movement:m1')
    expect(formatDetail('targets')).toBe('targets')
  })

  it('drops unknown kinds and malformed ids', () => {
    expect(validateDetail('bogus:1')).toBeUndefined()
    expect(validateDetail('building:')).toBeUndefined()
    expect(validateDetail('building:<script>')).toBeUndefined()
    expect(validateDetail(42)).toBeUndefined()
    expect(validateDetail('cell:0:12')).toBeUndefined()
    expect(validateDetail('send:12:12:dance')).toBeUndefined()
    expect(validateDetail('cell:120:88')).toBe('cell:120:88')
  })

  it('returns the id only for the asked kind', () => {
    expect(detailIdOf('building:solar_panel', 'building')).toBe('solar_panel')
    expect(detailIdOf('building:solar_panel', 'technology')).toBeNull()
    expect(detailIdOf(undefined, 'building')).toBeNull()
  })

  it('encodes map cells and the send wizard destination', () => {
    expect(cellDetailId({ x: 120, y: 88 })).toBe('120:88')
    expect(parseCellId('120:88')).toEqual({ x: 120, y: 88 })
    expect(parseCellId('120')).toBeNull()
    expect(sendDetailId({ x: 4, y: 5 }, MovementAction.ATTACK)).toBe('4:5:attack')
    expect(parseSendId('4:5:attack')).toEqual({ destination: { x: 4, y: 5 }, action: MovementAction.ATTACK })
    expect(parseSendId('4:5')).toEqual({ destination: { x: 4, y: 5 }, action: undefined })
  })
})
