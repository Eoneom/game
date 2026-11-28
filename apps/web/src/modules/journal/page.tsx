import React from 'react'
import classNames from 'classnames'
import { Link } from '@tanstack/react-router'
import type { JournalDataResponse } from '@eoneom/api-client'

import { formatDate } from '#helpers/transform'
import { useOptionalLocation } from '#location/context'
import { useJournal, useJournalFragment } from '#expedition/hooks'
import { ChainRelicBlock, JournalRelicsTab } from '#journal/relics-tab'

type Arc = JournalDataResponse['arcs'][number]

/** « Piste ouverte », « Schéma complet », « Relique exhumée » (slice 049). */
const arcStatus = (arc: Arc): string | null => {
  if (!arc.chain) return null
  if (arc.chain.status === 'completed') return arc.chain.acquisition === 'rebuild' ? 'Schéma complet' : 'Relique exhumée'
  if (arc.chain.open_site) return 'Piste ouverte'
  return arc.chain.status === 'in_progress' ? 'En cours' : null
}

/** Slots 1…total of an arc: the owned fragment of that order, or a missing slot (never named). */
export const arcSlots = (arc: Arc): ({ kind: 'owned', fragment: Arc['fragments'][number] } | { kind: 'missing', order: number })[] => {
  const slots: ReturnType<typeof arcSlots> = []
  const total = Math.max(arc.total, arc.fragments.length)
  for (let order = 1; order <= total; order += 1) {
    const fragment = arc.fragments.find(candidate => candidate.order === order)
    slots.push(fragment ? { kind: 'owned', fragment } : { kind: 'missing', order })
  }
  return slots
}

const MapLink: React.FC<{ x: number, y: number }> = ({ x, y }) => {
  const location = useOptionalLocation()
  if (location?.cityId) {
    return <Link to="/city/$cityId/world/map" params={{ cityId: location.cityId }} search={{ x, y }} className="text-meta text-amber">Voir sur la carte</Link>
  }
  if (location?.outpostId) {
    return <Link to="/outpost/$outpostId/world/map" params={{ outpostId: location.outpostId }} search={{ x, y }} className="text-meta text-amber">Voir sur la carte</Link>
  }
  return null
}

const Reader: React.FC<{ fragmentId: string, onSelect: (fragment: string | undefined) => void }> = ({ fragmentId, onSelect }) => {
  const { data: fragment, error, isPending } = useJournalFragment(fragmentId)
  if (isPending) return <p className="m-0 text-body text-label">Chargement…</p>
  if (!fragment) return <p className="m-0 text-body text-danger">{error ? 'Ce fragment ne fait pas partie de votre Journal.' : ''}</p>
  return (
    <article className="space-y-3" aria-labelledby="journal-fragment-title">
      <h2 id="journal-fragment-title" className="m-0 text-title text-amber">{fragment.title}</h2>
      <p className="m-0 text-meta uppercase tracking-wider text-label">{fragment.source}</p>
      <p className="m-0 max-w-[65ch] whitespace-pre-line text-body leading-relaxed text-ink">{fragment.text}</p>
      <div className="flex flex-wrap gap-3">
        <button type="button" className="cursor-pointer text-meta text-amber-dim underline hover:text-amber" onClick={() => onSelect(undefined)}>
          Retour à l&apos;arc
        </button>
        {fragment.next_fragment_id && (
          <button type="button" className="cursor-pointer text-meta text-amber underline" onClick={() => onSelect(fragment.next_fragment_id ?? undefined)}>
            Fragment suivant
          </button>
        )}
      </div>
    </article>
  )
}

const ArcPage: React.FC<{ arc: Arc, onRead: (fragment: string) => void, onRelics: () => void }> = ({ arc, onRead, onRelics }) => (
  <div className="space-y-3">
    <header className="space-y-1">
      <h2 className="m-0 text-title text-amber">{arc.locked ? '???' : arc.title}</h2>
      <p className="m-0 text-meta text-label">{arc.owned} / {arc.total}{arcStatus(arc) ? ` · ${arcStatus(arc)}` : ''}</p>
    </header>
    {arc.chain && !arc.locked && <ChainRelicBlock relicCode={arc.chain.relic} onOpen={onRelics} />}
    {arc.chain?.open_site && (
      <p className="m-0 text-body text-amber-dim">
        Piste ouverte : <span className="text-ink">{arc.chain.open_site.name}</span> ({arc.chain.open_site.coordinates.x}, {arc.chain.open_site.coordinates.y}){' '}
        <MapLink x={arc.chain.open_site.coordinates.x} y={arc.chain.open_site.coordinates.y} />
      </p>
    )}
    {arc.locked ? (
      <p className="m-0 text-body text-label">Ces documents ne vous parlent pas encore. Continuez d&apos;explorer.</p>
    ) : (
      <ol className="m-0 list-none space-y-1 p-0">
        {arcSlots(arc).map(slot => slot.kind === 'owned' ? (
          <li key={slot.fragment.id}>
            <button
              type="button"
              onClick={() => onRead(slot.fragment.id)}
              className="flex w-full cursor-pointer items-center gap-2 rounded-sm border border-rust/40 px-3 py-2 text-left hover:border-amber"
            >
              {slot.fragment.unread && <span aria-label="non lu" className="h-2 w-2 shrink-0 rounded-full bg-amber" />}
              <span className="flex-1 text-body text-ink">{slot.fragment.title}</span>
              <span className="text-meta text-label">{formatDate(slot.fragment.acquired_at)}</span>
            </button>
          </li>
        ) : (
          <li key={`missing-${slot.order}`} className="rounded-sm border border-dashed border-rust/30 px-3 py-2 text-body text-label">
            Fragment manquant
          </li>
        ))}
      </ol>
    )}
  </div>
)

/**
 * The Journal (slice 049): arcs on the left (lore, then chains), the selected arc or the fragment reader on the
 * right. Missing fragments are never named; locked arcs show « ??? ».
 */
export const JournalPage: React.FC<{
  arcId?: string
  fragmentId?: string
  /** Slice 050: the « Reliques » tab. */
  tab?: 'arcs' | 'relics'
  onSelect: (next: { arc?: string, fragment?: string, tab?: 'relics' }) => void
}> = ({ arcId, fragmentId, tab = 'arcs', onSelect }) => {
  const { data: journal, isPending } = useJournal()
  const arcs = journal?.arcs ?? []
  const selected = arcs.find(arc => arc.id === arcId) ?? arcs.find(arc => arc.fragments.some(fragment => fragment.id === fragmentId)) ?? arcs[0]

  return (
    <section className="space-y-4">
      <header className="flex flex-wrap items-baseline justify-between gap-3 border-b border-rust/50 pb-3">
        <h1 className="m-0 text-page text-amber">Journal</h1>
        {journal && journal.unread_count > 0 && (
          <p className="m-0 text-meta text-label"><span className="font-mono text-amber">{journal.unread_count}</span> non lu{journal.unread_count > 1 ? 's' : ''}</p>
        )}
      </header>
      <div role="tablist" aria-label="Sections du Journal" className="flex gap-2">
        {([
          [ 'arcs', 'Récits' ],
          [ 'relics', 'Reliques' ],
        ] as const).map(([ id, label ]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => onSelect(id === 'relics' ? { tab: 'relics' } : {})}
            className={classNames(
              'cursor-pointer rounded-sm border px-3 py-1 text-meta uppercase tracking-wide',
              tab === id ? 'border-amber text-amber' : 'border-rust/40 text-amber-dim hover:border-rust'
            )}
          >
            {label}
          </button>
        ))}
      </div>
      {tab === 'relics' && <JournalRelicsTab />}
      {tab === 'arcs' && isPending && <p className="m-0 text-body text-label">Chargement…</p>}
      {tab === 'arcs' && journal && (
        <div className="grid gap-4 md:grid-cols-[16rem_1fr]">
          <nav aria-label="Arcs du Journal">
            <ul className="m-0 list-none space-y-1 p-0">
              {arcs.map(arc => (
                <li key={arc.id}>
                  <button
                    type="button"
                    aria-current={arc.id === selected?.id ? true : undefined}
                    onClick={() => onSelect({ arc: arc.id })}
                    className={classNames(
                      'flex w-full cursor-pointer flex-col rounded-sm border px-3 py-2 text-left transition',
                      arc.id === selected?.id ? 'border-amber bg-chrome' : 'border-rust/40 hover:border-rust'
                    )}
                  >
                    <span className={classNames('text-body', arc.locked ? 'text-label' : 'text-ink')}>{arc.locked ? '???' : arc.title}</span>
                    <span className="text-meta text-label">
                      {arc.owned} / {arc.total}{arcStatus(arc) ? ` · ${arcStatus(arc)}` : ''}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </nav>
          <div className="surface-panel border-edge p-4">
            {fragmentId
              ? <Reader fragmentId={fragmentId} onSelect={fragment => onSelect({ arc: selected?.id, fragment })} />
              : selected && <ArcPage arc={selected} onRead={fragment => onSelect({ arc: selected.id, fragment })} onRelics={() => onSelect({ tab: 'relics' })} />}
          </div>
        </div>
      )}
    </section>
  )
}
