import React from 'react'
import { Link } from '@tanstack/react-router'

const RouterLink = Link as unknown as React.ComponentType<{ to: string, search?: Record<string, string>, className?: string, children: React.ReactNode }>

/** Toast body of slice 049: the text and one action link (« Décider », « Lire »). */
export const ExpeditionToastContent: React.FC<{ text: string, label: string, to: string, search?: Record<string, string> }> = ({ text, label, to, search }) => (
  <span>
    {text}{' '}
    <RouterLink to={to} search={search} className="text-amber underline">{label}</RouterLink>
  </span>
)
