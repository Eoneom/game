import React from 'react'
import { Link } from '@tanstack/react-router'
import classNames from 'classnames'

const RouterLink = Link as unknown as React.ComponentType<{
  to: string
  params?: Record<string, string>
  search?: Record<string, string>
  className?: string
  children: React.ReactNode
}>

/** « Chargement… » in one look (slice 067 §3.9): the 040 meta size, announced politely, `aria-busy`. */
export const Loading: React.FC<{ label?: string, className?: string }> = ({ label = 'Chargement…', className }) => (
  <p role="status" aria-busy="true" className={classNames('m-0 text-meta text-label', className)}>
    {label}
  </p>
)

interface EmptyStateAction {
  label: string
  to: string
  params?: Record<string, string>
  search?: Record<string, string>
}

/** An empty list: one sentence and an optional call to action link (slice 067 §3.9, from the dashboard cards, 042). */
export const EmptyState: React.FC<{
  children: React.ReactNode
  cta?: EmptyStateAction
  className?: string
}> = ({ children, cta, className }) => (
  <p className={classNames('m-0 text-meta text-amber-dim', className)}>
    {children}
    {cta ? (
      <>
        {' '}
        <RouterLink to={cta.to} params={cta.params} search={cta.search} className="text-amber">
          {cta.label}
        </RouterLink>
      </>
    ) : null}
  </p>
)
