import React from 'react'
import { render } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const burstOnDock = vi.hoisted(() => vi.fn())
vi.mock('#ui/shell/completion', () => ({ burstOnDock }))

import { JOURNAL_APPEARED_TEXT, announceJournal, resetJournalAppearance, useJournalAppearance } from '#journal/appearance'
import { resetRadio, useRadioMessages } from '#ui/radio/store'

let messages: ReturnType<typeof useRadioMessages> = []
const Probe: React.FC<{ visible: boolean | undefined }> = ({ visible }) => {
  useJournalAppearance(visible)
  messages = useRadioMessages()
  return null
}

describe('Journal appearance (slice 059)', () => {
  beforeEach(() => {
    resetJournalAppearance()
    resetRadio()
    burstOnDock.mockReset()
    messages = []
  })

  it('announces the carnet on MONDE once, and bursts on the dock icon when it appears', () => {
    const { rerender } = render(<Probe visible={false} />)
    announceJournal()
    announceJournal()
    rerender(<Probe visible={false} />)
    expect(messages).toEqual([
      expect.objectContaining({
        channel: 'monde',
        text: JOURNAL_APPEARED_TEXT,
        action: 'Lire',
        link: { to: '/journal', search: { carnet: '1' } },
      }),
    ])
    expect(JOURNAL_APPEARED_TEXT).toBe('Un carnet s\'ouvre. Vos éclaireurs y ont glissé ce qu\'ils ont trouvé.')
    expect(burstOnDock).not.toHaveBeenCalled()
    rerender(<Probe visible />)
    expect(burstOnDock).toHaveBeenCalledTimes(1)
    expect(burstOnDock).toHaveBeenCalledWith('journal')
    rerender(<Probe visible />)
    expect(burstOnDock).toHaveBeenCalledTimes(1)
  })

  it('announces a Journal that becomes visible during the session (a world entry)', () => {
    const { rerender } = render(<Probe visible={false} />)
    rerender(<Probe visible />)
    expect(messages.map(message => message.text)).toEqual([ JOURNAL_APPEARED_TEXT ])
    expect(burstOnDock).toHaveBeenCalledTimes(1)
  })

  it('stays quiet for a Journal already visible at load', () => {
    const { rerender } = render(<Probe visible={undefined} />)
    rerender(<Probe visible />)
    expect(messages).toEqual([])
    expect(burstOnDock).not.toHaveBeenCalled()
  })
})
