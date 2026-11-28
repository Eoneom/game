import React, { useEffect, useRef } from 'react'
import { useQuery } from '@tanstack/react-query'
import type { AdminWorldDataResponse, GenericResponse } from '@eoneom/api-client'

import { useAuth } from '#auth/context'
import { client } from '#helpers/api'
import { isError } from '#helpers/assertion'
import { formatDate } from '#helpers/transform'
import { useWorldTerrain } from '#map/hooks'
import { reliefImage } from '#map/layers/terrain'
import { TERRAIN_LABELS, TERRAIN_LEGEND, terrainColor } from '#map/relief'

const unwrap = <T,>(res: GenericResponse<T>): T => {
  if (isError(res)) throw new Error(res.error_code)
  if (!res.data) throw new Error('no data')
  return res.data
}

const percent = (value: number): string => `${(value * 100).toFixed(1).replace('.', ',')} %`

/** Target proportions of slice 055 §3, checked by the generator tests (± 5 points). */
const proportionRows = (proportions: AdminWorldDataResponse['proportions']): { label: string; value: string; target: string }[] => [
  { label: 'Eau (mer, lacs, villes englouties) de toutes les cases', value: percent(proportions.water), target: '30 %' },
  { label: 'Dernières forêts', value: percent(proportions.forest), target: '≤ 4 %' },
  { label: 'Chaleur (plaine brûlée, désert, dunes, salines)', value: percent(proportions.heat), target: '25 %' },
  { label: 'Relief (collines, montagnes, sommets)', value: percent(proportions.relief), target: '20 %' },
  { label: 'Sommets', value: percent(proportions.peak), target: '≤ 3 %' },
  { label: 'Ruines de notre ère', value: percent(proportions.human), target: '8 %' },
  { label: 'Marais', value: percent(proportions.marsh), target: '6 %' },
  { label: 'Cases habitables', value: percent(proportions.livable), target: '≥ 55 %' },
  { label: 'Embouchures de rivières', value: String(proportions.river_mouths), target: '≥ 6' },
]

const cellClass = 'border-b border-rust/30 px-2 py-1 text-left text-meta align-top'

/** « Monde » on the operator console (slices 021 / 055): seed, generator version, proportions and the full relief. */
export const AdminWorldPage: React.FC = () => {
  const { token } = useAuth()
  const { data, isPending } = useQuery({
    queryKey: [ 'admin', 'world' ] as const,
    queryFn: async () => unwrap(await client.admin.getWorld(token ?? '')),
    enabled: !!token,
  })
  const { data: grid } = useWorldTerrain()
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const ctx = canvasRef.current?.getContext('2d')
    const relief = grid ? reliefImage(grid).canvas : null
    if (!ctx || !relief) return
    ctx.drawImage(relief, 0, 0)
  }, [ grid ])

  return (
    <section className="surface-panel space-y-3 overflow-auto p-4">
      <h2 className="m-0 text-heading text-amber">Monde</h2>
      {isPending && <p className="m-0 text-meta text-label">Chargement…</p>}
      {data && (
        <div className="flex flex-wrap gap-4">
          <div className="min-w-0 flex-1 space-y-3">
            <p className="m-0 text-body text-ink">
              Graine <span className="font-mono tabular-nums">{data.seed ?? '—'}</span> · version du générateur{' '}
              <span className="font-mono tabular-nums">{data.generator_version ?? '—'}</span> · {data.size} × {data.size} cases
              {data.generated_at ? ` · généré le ${formatDate(data.generated_at)}` : ''}
            </p>
            <table className="w-full border-collapse">
              <thead>
                <tr>
                  <th className={cellClass}>Part</th>
                  <th className={cellClass}>Monde</th>
                  <th className={cellClass}>Cible</th>
                </tr>
              </thead>
              <tbody>
                {proportionRows(data.proportions).map(row => (
                  <tr key={row.label}>
                    <td className={cellClass}>{row.label}</td>
                    <td className={`${cellClass} font-mono tabular-nums text-ink`}>{row.value}</td>
                    <td className={`${cellClass} text-label`}>{row.target}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <h3 className="m-0 text-meta font-semibold text-label">Cases par terrain</h3>
            <ul className="m-0 grid list-none grid-cols-2 gap-x-4 gap-y-1 p-0 text-meta text-ink">
              {TERRAIN_LEGEND.map(terrain => (
                <li key={terrain} className="flex items-center gap-2">
                  <span aria-hidden className="inline-block h-3 w-3 shrink-0 border border-black/40" style={{ background: terrainColor(terrain) }} />
                  <span className="flex-1">{TERRAIN_LABELS[terrain]}</span>
                  <span className="font-mono tabular-nums">{(data.proportions.counts[terrain] ?? 0).toLocaleString('fr-FR')}</span>
                </li>
              ))}
            </ul>
          </div>
          <figure className="m-0 shrink-0">
            <canvas
              ref={canvasRef}
              width={data.size}
              height={data.size}
              className="block border border-edge"
              style={{ width: data.size, height: data.size }}
              aria-label="Aperçu du monde entier en relief ombré"
              role="img"
            />
            <figcaption className="mt-1 text-caption text-label">Aperçu : une case par pixel, le nord en haut.</figcaption>
          </figure>
        </div>
      )}
    </section>
  )
}
