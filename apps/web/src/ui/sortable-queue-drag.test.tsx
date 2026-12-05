import React from 'react'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { SortableQueueList } from '#ui/sortable-queue-list'

interface Row {
  id: string
  code: string
  name: string
}

const ROW_HEIGHT = 40

/** jsdom lays nothing out: each row gets a box under the previous one, so the keyboard sensor can move between them. */
const layOutRows = () => vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
  const row = this.closest('li')
  const index = row?.parentElement ? Array.from(row.parentElement.children).indexOf(row) : 0
  const top = index * ROW_HEIGHT
  return { x: 0, y: top, top, left: 0, right: 300, bottom: top + ROW_HEIGHT - 4, width: 300, height: ROW_HEIGHT - 4, toJSON: () => ({}) } as DOMRect
})

const rows: Row[] = [
  { id: 'a', code: 'farm', name: 'Ferme niveau 2' },
  { id: 'b', code: 'mine', name: 'Usine niveau 4' },
  { id: 'c', code: 'farm', name: 'Ferme niveau 3' },
]

const renderList = (items: Row[] = rows) => {
  const onReorder = vi.fn()
  render(
    <SortableQueueList
      items={items}
      getId={row => row.id}
      getLabel={row => row.name}
      groupOf={row => row.code}
      blockedReason="Les niveaux d’un même bâtiment gardent leur ordre"
      onReorder={onReorder}
      renderContent={row => <span>{row.name}</span>}
    />
  )
  return onReorder
}

/** The dnd-kit live region: what a screen reader hears during a keyboard drag. */
const announced = () => screen.getAllByRole('status').map(node => node.textContent).join(' ')

const press = async (element: Element, key: string, code = key) => {
  await act(async () => {
    fireEvent.keyDown(element, { key, code })
    await new Promise(resolve => setTimeout(resolve, 0))
  })
}

describe('SortableQueueList keyboard drag', () => {
  beforeEach(() => {
    layOutRows()
  })
  afterEach(() => vi.restoreAllMocks())

  it('picks a row with Space, moves it down with the arrow and drops it there', async () => {
    const onReorder = renderList([ rows[1], rows[0], rows[2] ].map((row, index) => index === 2 ? { ...row, code: 'other' } : row))
    const handle = screen.getByRole('button', { name: 'Déplacer Usine niveau 4' })
    handle.focus()

    await press(handle, ' ', 'Space')
    expect(announced()).toContain('Usine niveau 4 au-dessus de la position 1 sur 3.')

    await press(handle, 'ArrowDown')
    expect(announced()).toContain('Usine niveau 4 au-dessus de la position 2 sur 3.')
    expect(screen.getByText('Ferme niveau 2').closest('li')).toHaveAttribute('data-drop-indicator', 'after')

    await press(handle, ' ', 'Space')
    expect(onReorder).toHaveBeenCalledWith([ 'a', 'b', 'c' ])
    expect(announced()).toContain('Usine niveau 4 déposé en position 2 sur 3.')
  })

  it('marks a move past a level of the same building as impossible and keeps the order on drop', async () => {
    const onReorder = renderList([ rows[0], rows[2], rows[1] ])
    const handle = screen.getByRole('button', { name: 'Déplacer Ferme niveau 2' })
    handle.focus()

    await press(handle, ' ', 'Space')
    await press(handle, 'ArrowDown')
    expect(announced()).toContain('Position 2 sur 3 impossible : Les niveaux d’un même bâtiment gardent leur ordre.')
    const target = screen.getByText('Ferme niveau 3').closest('li')
    expect(target).toHaveAttribute('title', 'Les niveaux d’un même bâtiment gardent leur ordre')

    await press(handle, ' ', 'Space')
    expect(onReorder).not.toHaveBeenCalled()
    expect(announced()).toContain('Ferme niveau 2 reste en position 1 sur 3.')
  })

  it('cancels a drag with Escape', async () => {
    const onReorder = renderList()
    const handle = screen.getByRole('button', { name: 'Déplacer Usine niveau 4' })
    handle.focus()

    await press(handle, ' ', 'Space')
    await press(handle, 'ArrowUp')
    await press(handle, 'Escape')

    expect(onReorder).not.toHaveBeenCalled()
    expect(announced()).toContain('Déplacement annulé. Usine niveau 4 reste en position 2 sur 3.')
  })

  it('gives keyboard instructions in French', () => {
    renderList()

    expect(document.body).toHaveTextContent('Pour déplacer un élément de la file d’attente, appuyez sur Espace ou Entrée')
  })
})
