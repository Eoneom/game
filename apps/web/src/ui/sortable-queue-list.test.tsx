import React from 'react'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { SortableQueueList } from '#ui/sortable-queue-list'

interface Row {
  id: string
  code: string
  name: string
}

const rows: Row[] = [
  { id: 'a', code: 'farm', name: 'Ferme niveau 2' },
  { id: 'b', code: 'mine', name: 'Usine niveau 4' },
  { id: 'c', code: 'farm', name: 'Ferme niveau 3' },
]

const renderList = (items: Row[] = rows, onReorder = vi.fn()) => {
  render(
    <SortableQueueList
      items={items}
      getId={row => row.id}
      getLabel={row => row.name}
      groupOf={row => row.code}
      blockedReason="Les niveaux d’un même bâtiment gardent leur ordre"
      onReorder={onReorder}
      renderContent={row => <span>{row.name}</span>}
      renderActions={() => <button type="button">Annuler</button>}
    />
  )
  return onReorder
}

const rowOf = (name: string) => screen.getByText(name).closest('li') as HTMLElement

describe('SortableQueueList', () => {
  it('gives every waiting row a grab handle and ↑/↓ buttons', () => {
    renderList()
    for (const row of rows) {
      const item = within(rowOf(row.name))
      expect(item.getByRole('button', { name: `Déplacer ${row.name}` })).toBeInTheDocument()
      expect(item.getByRole('button', { name: 'Monter' })).toBeInTheDocument()
      expect(item.getByRole('button', { name: 'Descendre' })).toBeInTheDocument()
    }
  })

  it('disables ↑ on the first row and ↓ on the last', () => {
    renderList()
    expect(within(rowOf('Ferme niveau 2')).getByRole('button', { name: 'Monter' })).toBeDisabled()
    expect(within(rowOf('Ferme niveau 3')).getByRole('button', { name: 'Descendre' })).toBeDisabled()
  })

  it('moves a row up or down with the buttons', async () => {
    const user = userEvent.setup()
    const onReorder = renderList()

    await user.click(within(rowOf('Usine niveau 4')).getByRole('button', { name: 'Monter' }))
    expect(onReorder).toHaveBeenLastCalledWith([ 'b', 'a', 'c' ])

    await user.click(within(rowOf('Usine niveau 4')).getByRole('button', { name: 'Descendre' }))
    expect(onReorder).toHaveBeenLastCalledWith([ 'a', 'c', 'b' ])
  })

  it('shows a move past a level of the same building as not allowed, with the reason', async () => {
    const user = userEvent.setup()
    const onReorder = renderList([ rows[0], rows[2], rows[1] ])

    const down = within(rowOf('Ferme niveau 2')).getByRole('button', { name: 'Descendre' })
    expect(down).toBeDisabled()
    expect(down).toHaveAttribute('title', 'Les niveaux d’un même bâtiment gardent leur ordre')
    await user.click(down)
    expect(onReorder).not.toHaveBeenCalled()

    const up = within(rowOf('Ferme niveau 3')).getByRole('button', { name: 'Monter' })
    expect(up).toBeDisabled()
    expect(up).toHaveAttribute('title', 'Les niveaux d’un même bâtiment gardent leur ordre')
  })

  it('shows no move controls for a single waiting row', () => {
    renderList([ rows[0] ])
    expect(screen.queryByRole('button', { name: 'Monter' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Déplacer/ })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Annuler' })).toBeInTheDocument()
  })
})
