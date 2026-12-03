import React from 'react'
import { WORLD_SIZE } from '@eoneom/api-client'

import { CoordinatesLink } from '#ui/coordinates-link'

/** Spaces allowed around the numbers and the comma: normal, non-breaking and narrow non-breaking. */
const COORDINATES = /\([   ]*([1-9]\d{0,2})[   ]*,[   ]*([1-9]\d{0,2})[   ]*\)/g
const MAX_LINKS = 20

const inWorld = (value: number): boolean => value >= 1 && value <= WORLD_SIZE

/**
 * Free text with every « (x, y) » turned into a coordinates link that keeps the original spelling (slice 067 §1.4).
 * Only that pattern: « 12:34 », « 12.34 », « 12,34 » and « [12, 34] » stay text. Returns fragments, so the line breaks
 * and `whitespace-pre-wrap` of the surrounding element are kept.
 */
export const LinkifiedText: React.FC<{ text: string }> = ({ text }) => {
  const parts: React.ReactNode[] = []
  let last = 0
  let links = 0
  for (const match of text.matchAll(COORDINATES)) {
    if (links >= MAX_LINKS) break
    const x = Number(match[1])
    const y = Number(match[2])
    if (!inWorld(x) || !inWorld(y)) continue
    const start = match.index ?? 0
    if (start > last) parts.push(text.slice(last, start))
    parts.push(<CoordinatesLink key={start} coordinates={{ x, y }}>{match[0]}</CoordinatesLink>)
    last = start + match[0].length
    links++
  }
  if (links === 0) return <>{text}</>
  if (last < text.length) parts.push(text.slice(last))
  return <>{parts}</>
}
