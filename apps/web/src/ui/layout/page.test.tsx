import React from 'react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { LayoutPage } from '#ui/layout/page'
import { ShellContext } from '#ui/shell/detail-panel'

vi.mock('#ui/shell/detail', () => ({ useDetail: () => ({ detail: null, open: vi.fn(), close: vi.fn() }) }))

describe('LayoutPage (043)', () => {
  it('uses a fixed 28rem details column on xl and stacks below', () => {
    const { container } = render(<LayoutPage details={<p>Détails</p>}><p>Grille</p></LayoutPage>)
    const grid = container.firstElementChild
    expect(grid).toHaveClass('grid-cols-1', 'xl:grid-cols-[minmax(0,1fr)_28rem]', 'xl:grid-rows-1')
    expect(grid?.className).not.toMatch(/lg:grid-cols/)
    expect(screen.getByText('Détails').closest('aside')).toBeInTheDocument()
  })

  it('renders the list alone without details', () => {
    const { container } = render(<LayoutPage><p>Grille</p></LayoutPage>)
    expect(container.firstElementChild).toHaveClass('flex', 'flex-col')
    expect(container.querySelector('aside')).toBeNull()
  })

  it('moves the details to the detail panel in the game shell, only with a selection (slice 057)', () => {
    const slot = document.createElement('div')
    document.body.appendChild(slot)
    const shell = { detailSlot: slot, occludedLeft: 0, registerDetail: () => () => undefined }
    const { rerender, container } = render(
      <ShellContext.Provider value={shell}>
        <LayoutPage details={<p>Fiche</p>} detail={{ title: 'Bâtiment', open: false }}><p>Grille</p></LayoutPage>
      </ShellContext.Provider>
    )
    expect(screen.queryByText('Fiche')).toBeNull()
    expect(container.querySelector('aside')).toBeNull()

    rerender(
      <ShellContext.Provider value={shell}>
        <LayoutPage details={<p>Fiche</p>} detail={{ title: 'Bâtiment', open: true }}><p>Grille</p></LayoutPage>
      </ShellContext.Provider>
    )
    expect(slot).toHaveTextContent('Fiche')
    expect(screen.getByRole('complementary', { name: 'Bâtiment' })).toBeInTheDocument()
    slot.remove()
  })
})
