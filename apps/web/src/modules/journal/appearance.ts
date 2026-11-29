import { useEffect, useRef } from 'react'

import { pushRadio } from '#ui/radio/store'
import { burstOnDock } from '#ui/shell/completion'

/** Slice 059 §3: the MONDE radio message when the Journal appears. */
export const JOURNAL_APPEARED_TEXT = 'Un carnet s\'ouvre. Vos éclaireurs y ont glissé ce qu\'ils ont trouvé.'

let announced = false
let burstPending = false

/**
 * The Journal appears (first fragment, or first « Chroniques du monde » entry): the MONDE radio message, whose « Lire »
 * opens the opening page, and a burst on the dock icon as soon as it is drawn. Once per session.
 */
export const announceJournal = (): void => {
  if (announced) return
  announced = true
  burstPending = true
  pushRadio({
    id: 'journal-appeared',
    channel: 'monde',
    text: JOURNAL_APPEARED_TEXT,
    action: 'Lire',
    link: { to: '/journal', search: { carnet: '1' } },
  })
}

/**
 * Dock side of the appearance: a Journal that becomes visible during the session (a world entry unlocked, or a first
 * fragment the WebSocket listener did not see) is announced, and the pending burst plays once the icon is in the DOM.
 */
export const useJournalAppearance = (visible: boolean | undefined): void => {
  const previous = useRef(visible)
  useEffect(() => {
    if (previous.current === false && visible === true) announceJournal()
    previous.current = visible
    if (visible && burstPending) {
      burstPending = false
      burstOnDock('journal')
    }
  }, [ visible ])
}

/** Tests: forget what this session announced. */
export const resetJournalAppearance = (): void => {
  announced = false
  burstPending = false
}
