import React from 'react'
import { Link } from '@tanstack/react-router'

import { useLogout } from '#auth/hooks'
import { useAdminOpenBugReportCount } from '#admin/bug-reports/hooks'

export const AdminShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { mutate: logout } = useLogout()
  const openBugReports = useAdminOpenBugReportCount()

  const RouterLink = Link as React.ComponentType<{
    to: string
    className?: string
    children: React.ReactNode
  }>

  return (
    <div className="app-shell admin-surface-page relative flex h-full min-h-screen flex-col overflow-hidden text-amber">
      <header className="surface-frame z-10 flex shrink-0 items-center justify-between gap-3 border-b border-rust/70 px-4 py-3 shadow-[0_4px_14px_rgba(0,0,0,0.35)]">
        <div className="min-w-0">
          <h1 className="m-0 text-heading font-normal tracking-wide text-amber">
            Console opérateur
          </h1>
          <p className="m-0 text-caption text-amber-dim">
            Observabilité des joueurs système — hors interface de jeu
          </p>
        </div>
        <nav className="flex shrink-0 items-center gap-2">
          <RouterLink
            to="/admin"
            className="rounded-sm border border-rust/50 px-2 py-1 text-meta text-amber-dim transition hover:border-amber/40 hover:text-amber"
          >
            Observabilité IA
          </RouterLink>
          <RouterLink
            to="/admin/combat-simulator"
            className="rounded-sm border border-rust/50 px-2 py-1 text-meta text-amber-dim transition hover:border-amber/40 hover:text-amber"
          >
            Simulateur de combat
          </RouterLink>
          <RouterLink
            to="/admin/objectives"
            className="rounded-sm border border-rust/50 px-2 py-1 text-meta text-amber-dim transition hover:border-amber/40 hover:text-amber"
          >
            Objectifs
          </RouterLink>
          <RouterLink
            to="/admin/relics"
            className="rounded-sm border border-rust/50 px-2 py-1 text-meta text-amber-dim transition hover:border-amber/40 hover:text-amber"
          >
            Reliques
          </RouterLink>
          <RouterLink
            to="/admin/guilds"
            className="rounded-sm border border-rust/50 px-2 py-1 text-meta text-amber-dim transition hover:border-amber/40 hover:text-amber"
          >
            Guildes
          </RouterLink>
          <RouterLink
            to="/admin/world-events"
            className="rounded-sm border border-rust/50 px-2 py-1 text-meta text-amber-dim transition hover:border-amber/40 hover:text-amber"
          >
            Événements mondiaux
          </RouterLink>
          <RouterLink
            to="/admin/world"
            className="rounded-sm border border-rust/50 px-2 py-1 text-meta text-amber-dim transition hover:border-amber/40 hover:text-amber"
          >
            Monde
          </RouterLink>
          <RouterLink
            to="/admin/bug-reports"
            className="rounded-sm border border-rust/50 px-2 py-1 text-meta text-amber-dim transition hover:border-amber/40 hover:text-amber"
          >
            Rapports de bug{openBugReports ? <span className="ml-1 rounded-sm bg-danger-deep/70 px-1 text-ink" title="Rapports ouverts">{openBugReports}</span> : null}
          </RouterLink>
          <RouterLink
            to="/inbox/report"
            className="rounded-sm border border-rust/50 px-2 py-1 text-meta text-amber-dim transition hover:border-amber/40 hover:text-amber"
          >
            Retour au jeu
          </RouterLink>
          <button
            type="button"
            className="rounded-sm border border-rust/50 px-2 py-1 text-meta text-amber-dim transition hover:border-danger hover:text-amber"
            onClick={() => logout()}
          >
            Se déconnecter
          </button>
        </nav>
      </header>
      <main className="flex min-h-0 flex-1 flex-col overflow-hidden p-4 md:p-5">
        {children}
      </main>
    </div>
  )
}
