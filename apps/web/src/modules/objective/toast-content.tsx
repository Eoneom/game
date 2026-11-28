import React from 'react'
import { Link } from '@tanstack/react-router'

const RouterLink = Link as unknown as React.ComponentType<{ to: string, className?: string, children: React.ReactNode }>

/** Toast body (slice 052): the text and, for Guide steps and groups, a « Voir » link to the panel. */
export const ObjectiveToastContent: React.FC<{ text: string, link: boolean }> = ({ text, link }) => (
  <span>
    {text}
    {link ? (
      <>
        {' '}
        <RouterLink to="/objectives" className="text-amber underline">Voir</RouterLink>
      </>
    ) : null}
  </span>
)
