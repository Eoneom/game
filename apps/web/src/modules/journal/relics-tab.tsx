import React from 'react'
import { Link } from '@tanstack/react-router'
import { BuildingCode, type RelicCatalogueEntry, type RelicCopyView } from '@eoneom/api-client'

import { useNow } from '#hook/now'
import { EntityThumb } from '#ui/entity-thumb'
import { relicImageSrc } from '#relic/image'
import { useRelics } from '#relic/hooks'
import { RelicPowerRow } from '#relic/power-row'

const ACQUISITION_LABEL: Record<RelicCatalogueEntry['acquisition'], string> = {
  rebuild: 'À reconstituer au Reliquaire',
  excavate: 'À déterrer sur un site de fouille',
}

/** « Étape 4 / 6 », « Récit complet », « Récit non commencé » */
export const chainProgressLabel = (entry: RelicCatalogueEntry): string => {
  if (entry.chain.status === 'completed') return 'Récit complet'
  if (entry.chain.status === 'not_started') return 'Récit non commencé'
  return `Étape ${entry.chain.step} / ${entry.chain.total}`
}

const HeldCopy: React.FC<{ copy: RelicCopyView }> = ({ copy }) => (
  <li className="text-meta text-amber-dim">
    Exemplaire {copy.copy_index}/3 à{' '}
    <Link
      to="/city/$cityId/base/building"
      params={{ cityId: copy.city.id }}
      search={{ code: BuildingCode.RELIQUARY }}
      className="text-amber underline"
    >
      {copy.city.name}
    </Link>
    {copy.dormant ? ' · en sommeil' : ''}
    {copy.state === 'in_transit' ? ' · en transfert' : ''}
    {copy.state === 'reserved' ? ' · en reconstitution' : ''}
  </li>
)

/** One relic the viewer knows of: art, flavour, path, chain progress, copies left, powers known or « ??? ». */
const RelicCatalogueCard: React.FC<{ entry: RelicCatalogueEntry, copies: RelicCopyView[], now: number }> = ({ entry, copies, now }) => (
  <article className="space-y-2 rounded-sm border border-rust/40 p-3" aria-label={entry.name}>
    <header className="flex gap-3">
      <EntityThumb src={relicImageSrc(entry.code)} alt="" size="xl" />
      <div className="min-w-0 flex-1 space-y-1">
        <h3 className="m-0 text-heading uppercase tracking-wide text-amber">{entry.name}</h3>
        <p className="m-0 text-meta text-label">{ACQUISITION_LABEL[entry.acquisition]} · {chainProgressLabel(entry)}</p>
        <p className="m-0 text-meta text-label">Exemplaires encore dans le monde : <span className="text-amber">{entry.copies_available} / {entry.copies_total}</span></p>
      </div>
    </header>
    <p className="m-0 max-w-[65ch] text-body text-ink">{entry.flavour}</p>
    {copies.length > 0 && <ul className="m-0 list-none space-y-1 p-0">{copies.map(copy => <HeldCopy key={copy.id} copy={copy} />)}</ul>}
    <ul className="m-0 list-none space-y-2 p-0">
      {entry.powers.map(power => <RelicPowerRow key={power.id} power={power} now={now} />)}
    </ul>
  </article>
)

/** The Journal « Reliques » tab (slice 050): the catalogue of relics the viewer knows of and their own copies. */
export const JournalRelicsTab: React.FC = () => {
  const { data, isPending, isError } = useRelics()
  const now = useNow(30_000)
  if (isPending) return <p className="m-0 text-body text-label">Chargement…</p>
  if (isError || !data) return <p className="m-0 text-body text-danger">Impossible de charger les reliques.</p>
  if (data.catalogue.length === 0) {
    return <p className="m-0 text-body text-label">Aucun document ne parle encore de reliques. Les récits trouvés en explorant y mènent.</p>
  }
  return (
    <section className="space-y-3" aria-label="Reliques connues">
      <p className="m-0 text-meta text-label">Reliques portées : <span className="text-amber">{data.limits.held} / {data.limits.max}</span></p>
      {data.catalogue.map(entry => (
        <RelicCatalogueCard key={entry.code} entry={entry} copies={data.copies.filter(copy => copy.relic_code === entry.code)} now={now} />
      ))}
    </section>
  )
}

/** The relic block of a chain arc: the relic, its path and what remains in the world. */
export const ChainRelicBlock: React.FC<{ relicCode: string, onOpen: () => void }> = ({ relicCode, onOpen }) => {
  const { data } = useRelics()
  const entry = data?.catalogue.find(candidate => candidate.code === relicCode)
  if (!entry) return null
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-sm border border-rust/40 p-2">
      <EntityThumb src={relicImageSrc(entry.code)} alt="" size="sm" />
      <p className="m-0 flex-1 text-meta text-amber-dim">
        <span className="text-amber">{entry.name}</span> · {ACQUISITION_LABEL[entry.acquisition]} · {entry.copies_available} / {entry.copies_total} exemplaires dans le monde
      </p>
      <button type="button" className="cursor-pointer text-meta text-amber underline" onClick={onOpen}>Voir la relique</button>
    </div>
  )
}
