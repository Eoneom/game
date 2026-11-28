import React from 'react'
import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { TroopCode } from '@eoneom/api-client'

import { MovementSendStance } from '#movement/send/stance'
import { MovementCreateWarning } from '#movement/send/warning'

describe('send wizard: expedition stance and warnings (slice 049)', () => {
  it('offers Prudence (default), Audace and Se retirer with the waiting help line', async () => {
    const onChange = vi.fn()
    render(<MovementSendStance stance="careful" onChange={onChange} />)
    expect(screen.getByRole('radio', { name: 'Prudence' })).toBeChecked()
    expect(screen.getByText('Vos troupes attendront vos ordres sur place jusqu\'à 6 h.')).toBeInTheDocument()
    await userEvent.click(screen.getByText('Audace'))
    expect(onChange).toHaveBeenCalledWith('bold')
  })

  it('warns that waiting troops count, flags a low capacity and blocks a site already searched', () => {
    render(
      <MovementCreateWarning
        isTemporaryOutpost={false}
        troops={[ { code: TroopCode.EXPLORER, count: 2 } ]}
        selectedTroops={{}}
        expedition={{ transport_capacity: 400, already_visited: true }}
      />
    )
    const statuses = screen.getAllByRole('status').map(status => [ status.textContent, status.getAttribute('data-blocking') ])
    expect(statuses).toEqual([
      [ 'Vous avez déjà fouillé ce site.', 'true' ],
      [ 'Les troupes restent sur le site jusqu\'à votre décision et comptent dans vos mouvements.', null ],
      [ 'Aucun transporteur : capacité de transport limitée à 400.', null ],
    ])
  })
})
