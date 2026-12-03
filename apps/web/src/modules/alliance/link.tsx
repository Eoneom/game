import React from 'react'
import { Link } from '@tanstack/react-router'
import classNames from 'classnames'

import { allianceDisplayName } from '#alliance/translations'

const RouterLink = Link as unknown as React.ComponentType<{
  to: string
  params: Record<string, string>
  className?: string
  children: React.ReactNode
}>

interface Props {
  id: string
  name: string
  tag?: string | null
  className?: string
}

/** `[TAG] Name` link to an Alliance's public page (slice 033), wherever an alliance is shown on its own (slice 067 §3.8). */
export const AllianceLink: React.FC<Props> = ({ id, name, tag, className }) => (
  <RouterLink
    to="/alliance/$allianceId"
    params={{ allianceId: id }}
    className={classNames('text-amber hover:underline', className)}
  >
    {allianceDisplayName(name, tag)}
  </RouterLink>
)
