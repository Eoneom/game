import React, { useEffect, useRef, useState } from 'react'
import classNames from 'classnames'
import { Link, useNavigate } from '@tanstack/react-router'
import type { JournalDataResponse } from '@eoneom/api-client'

import { formatDate } from '#helpers/transform'
import { useOptionalLocation } from '#location/context'
import { useJournal, useJournalFragment, useMarkJournalOpened } from '#expedition/hooks'
import { ChainRelicBlock, JournalRelicsTab } from '#journal/relics-tab'

type Arc = JournalDataResponse['arcs'][number]
type Fragment = Arc['fragments'][number]

/** What the arc list may ask for: an arc, a fragment, the « Reliques » tab or the opening page. */
type JournalSelection = { arc?: string, fragment?: string, tab?: 'relics', carnet?: true }

/** « Piste ouverte », « Schéma complet », « Relique exhumée » (slice 049). */
const arcStatus = (arc: Arc): string | null => {
  if (!arc.chain) return null
  if (arc.chain.status === 'completed') return arc.chain.acquisition === 'rebuild' ? 'Schéma complet' : 'Relique exhumée'
  if (arc.chain.open_site) return 'Piste ouverte'
  return 'En cours'
}

/** « 1 fragment », « 3 fragments »: the found count, never a total (slice 059). */
const foundLabel = (found: number): string => `${found} fragment${found > 1 ? 's' : ''}`

const arcSummary = (arc: Arc): string => [ foundLabel(arc.found), arcStatus(arc) ].filter(Boolean).join(' · ')

/**
 * Rows of a discovered arc (slice 059 §2): each owned fragment in order, a gap « … » wherever the order jumps (and
 * before the first one when it is not order 1), and a « Complet » mark only when the arc is complete. Nothing after
 * the last owned fragment otherwise: the player cannot tell whether more exist.
 */
export const arcRows = (arc: Pick<Arc, 'fragments' | 'complete'>): ({ kind: 'owned', fragment: Fragment } | { kind: 'gap', before: number } | { kind: 'complete' })[] => {
  const rows: ReturnType<typeof arcRows> = []
  let previous = 0
  for (const fragment of [ ...arc.fragments ].sort((a, b) => a.order - b.order)) {
    if (fragment.order > previous + 1) rows.push({ kind: 'gap', before: fragment.order })
    rows.push({ kind: 'owned', fragment })
    previous = fragment.order
  }
  if (arc.complete) rows.push({ kind: 'complete' })
  return rows
}

/** The arc of the player's first fragment (where the opening page leads). */
const firstArcId = (arcs: Arc[]): string | undefined => {
  let first: { arc: string, at: number } | null = null
  for (const arc of arcs) {
    for (const fragment of arc.fragments) {
      if (!first || fragment.acquired_at < first.at) first = { arc: arc.id, at: fragment.acquired_at }
    }
  }
  return first?.arc ?? arcs[0]?.id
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

/** Slice 059 §3: the in-world opening page, shown once per player and reread from « Le carnet ». */
const OpeningPage: React.FC<{ onContinue: () => void }> = ({ onContinue }) => (
  <article className="space-y-3" aria-labelledby="journal-carnet-title">
    <h2 id="journal-carnet-title" className="m-0 text-title text-amber">Le carnet</h2>
    <p className="m-0 max-w-[65ch] text-body leading-relaxed text-ink">
      Le carnet était coincé sous une dalle, emballé dans un sac étanche. Les premières pages sont vierges. Sur la couverture, quelqu&apos;un a gravé au couteau : « Ce qu&apos;on a trouvé. Ce qu&apos;on a compris. »
    </p>
    <p className="m-0 max-w-[65ch] text-body leading-relaxed text-ink">
      Vos éclaireurs y ont glissé le document qu&apos;ils rapportaient. Chaque trace retrouvée dans les ruines viendra s&apos;y ajouter. Peut-être qu&apos;à la fin, quelqu&apos;un comprendra ce qui s&apos;est passé ici.
    </p>
    <button type="button" className="cursor-pointer text-meta text-amber underline" onClick={onContinue}>
      Ouvrir le carnet
    </button>
  </article>
)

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

const ArcPage: React.FC<{ arc: Arc, relicsTab: boolean, onRead: (fragment: string) => void, onRelics: () => void }> = ({ arc, relicsTab, onRead, onRelics }) => (
  <div className="space-y-3">
    <header className="space-y-1">
      <h2 className="m-0 text-title text-amber">{arc.title}</h2>
      <p className="m-0 text-meta text-label">{arcSummary(arc)}</p>
    </header>
    {arc.chain && relicsTab && <ChainRelicBlock relicCode={arc.chain.relic} onOpen={onRelics} />}
    {arc.chain?.open_site && (
      <p className="m-0 text-body text-amber-dim">
        Piste ouverte : <span className="text-ink">{arc.chain.open_site.name}</span> ({arc.chain.open_site.coordinates.x}, {arc.chain.open_site.coordinates.y}){' '}
        <MapLink x={arc.chain.open_site.coordinates.x} y={arc.chain.open_site.coordinates.y} />
      </p>
    )}
    <ol className="m-0 list-none space-y-1 p-0">
      {arcRows(arc).map(row => {
        if (row.kind === 'owned') {
          return (
            <li key={row.fragment.id}>
              <button
                type="button"
                onClick={() => onRead(row.fragment.id)}
                className="flex w-full cursor-pointer items-center gap-2 rounded-sm border border-rust/40 px-3 py-2 text-left hover:border-amber"
              >
                {row.fragment.unread && <span role="img" aria-label="non lu" className="h-2 w-2 shrink-0 rounded-full bg-amber" />}
                <span className="flex-1 text-body text-ink">{row.fragment.title}</span>
                <span className="text-meta text-label">{formatDate(row.fragment.acquired_at)}</span>
              </button>
            </li>
          )
        }
        if (row.kind === 'gap') {
          return (
            <li key={`gap-${row.before}`} aria-label="Lacune" className="px-3 text-body text-label">
              <span aria-hidden>…</span>
            </li>
          )
        }
        return <li key="complete" className="px-3 text-meta uppercase tracking-wide text-amber-dim">Complet</li>
      })}
    </ol>
  </div>
)

/** `/journal` while the Journal is hidden: back to the city dashboard, with no hint (slice 059 §1). */
const HiddenJournal: React.FC = () => {
  const navigate = useNavigate()
  const location = useOptionalLocation()
  const target = location?.cityId ? `/city/${location.cityId}/base` : '/'
  useEffect(() => {
    navigate({ to: target, replace: true })
  }, [ navigate, target ])
  return null
}

/**
 * The Journal (slices 049, 059): the discovered arcs on the left (lore, chains, then « Chroniques du monde »), the
 * selected arc or the fragment reader on the right. Found fragments only, with gaps « … » and no totals. The first
 * opening shows the opening page « Le carnet » (stored server-side), which a link at the top shows again.
 */
export const JournalPage: React.FC<{
  arcId?: string
  fragmentId?: string
  /** Slice 050: the « Reliques » tab (only once a relic clue exists, slice 059). */
  tab?: 'arcs' | 'relics'
  /** Slice 059: show the opening page. */
  carnet?: boolean
  onSelect: (next: JournalSelection) => void
}> = ({ arcId, fragmentId, tab = 'arcs', carnet = false, onSelect }) => {
  const { data: journal, isPending } = useJournal()
  const { mutate: markOpened } = useMarkJournalOpened()
  const [ welcoming, setWelcoming ] = useState(false)
  const [ welcomeDone, setWelcomeDone ] = useState(false)
  const marked = useRef(false)
  const unopened = Boolean(journal?.visible && !journal.opened)

  useEffect(() => {
    if (!unopened || marked.current) return
    marked.current = true
    setWelcoming(true)
    markOpened()
  }, [ unopened, markOpened ])

  if (journal && !journal.visible) return <HiddenJournal />

  const arcs = journal?.arcs ?? []
  const selected = arcs.find(arc => arc.id === arcId) ?? arcs.find(arc => arc.fragments.some(fragment => fragment.id === fragmentId)) ?? arcs[0]
  const relicsTab = journal?.relics_tab ?? false
  const shownTab = tab === 'relics' && relicsTab ? 'relics' : 'arcs'
  // Kept on screen after the server marked it opened, until the player moves on (even if marking failed).
  const opening = Boolean(journal) && (carnet || ((welcoming || unopened) && !welcomeDone))

  return (
    <section className="space-y-4">
      <header className="flex flex-wrap items-baseline justify-between gap-3 border-b border-rust/50 pb-3">
        <h1 className="m-0 text-page text-amber">Journal</h1>
        <div className="flex flex-wrap items-baseline gap-3">
          {journal && journal.unread_count > 0 && (
            <p className="m-0 text-meta text-label"><span className="font-mono text-amber">{journal.unread_count}</span> non lu{journal.unread_count > 1 ? 's' : ''}</p>
          )}
          {journal && !opening && (
            <button type="button" className="cursor-pointer text-meta text-amber-dim underline hover:text-amber" onClick={() => onSelect({ carnet: true })}>
              Le carnet
            </button>
          )}
        </div>
      </header>
      {isPending && <p className="m-0 text-body text-label">Chargement…</p>}
      {opening && (
        <div className="surface-panel border-edge p-4">
          <OpeningPage
            onContinue={() => {
              setWelcomeDone(true)
              onSelect({ arc: firstArcId(arcs) })
            }}
          />
        </div>
      )}
      {journal && !opening && relicsTab && (
        <div role="tablist" aria-label="Sections du Journal" className="flex gap-2">
          {([
            [ 'arcs', 'Récits' ],
            [ 'relics', 'Reliques' ],
          ] as const).map(([ id, label ]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={shownTab === id}
              onClick={() => onSelect(id === 'relics' ? { tab: 'relics' } : {})}
              className={classNames(
                'cursor-pointer rounded-sm border px-3 py-1 text-meta uppercase tracking-wide',
                shownTab === id ? 'border-amber text-amber' : 'border-rust/40 text-amber-dim hover:border-rust'
              )}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      {journal && !opening && shownTab === 'relics' && <JournalRelicsTab />}
      {journal && !opening && shownTab === 'arcs' && (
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
                    <span className="text-body text-ink">{arc.title}</span>
                    <span className="text-meta text-label">{arcSummary(arc)}{arc.complete && !arc.chain ? ' · Complet' : ''}</span>
                  </button>
                </li>
              ))}
            </ul>
          </nav>
          <div className="surface-panel border-edge p-4">
            {fragmentId
              ? <Reader fragmentId={fragmentId} onSelect={fragment => onSelect({ arc: selected?.id, fragment })} />
              : selected && <ArcPage arc={selected} relicsTab={relicsTab} onRead={fragment => onSelect({ arc: selected.id, fragment })} onRelics={() => onSelect({ tab: 'relics' })} />}
          </div>
        </div>
      )}
    </section>
  )
}
