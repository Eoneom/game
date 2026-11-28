import type { ExplorationContent } from '#content/exploration/index'
import { SITE_LIFETIME_MS } from '#core/site/constant/rules'
import type {
  Site,
  SiteSnapshot,
} from '#core/site/type'
import { scaleGameDurationMs } from '#shared/game-time-scale'

const DIRECTION_LABEL = {
  n: 'au nord',
  ne: 'au nord-est',
  e: 'à l\'est',
  se: 'au sud-est',
  s: 'au sud',
  sw: 'au sud-ouest',
  w: 'à l\'ouest',
  nw: 'au nord-ouest',
} as const

export class SiteService {
  /** Public sites last `SITE_LIFETIME_MS`, scaled by `GAME_TIME_SCALE`. */
  static publicExpiry(spawned_at: number): number {
    return spawned_at + scaleGameDurationMs(SITE_LIFETIME_MS)
  }

  /** A public site with visits left, not depleted nor expired; private and surfacing sites stay until removed. */
  static isActive(site: Site, at: number): boolean {
    if (site.kind !== 'public') {
      return true
    }
    return site.depleted_at === null
      && (site.visits_left ?? 0) > 0
      && (site.expires_at === null || site.expires_at > at)
  }

  static isVisibleTo(site: Site, player_id: string, at: number): boolean {
    if (site.kind === 'trace' || site.kind === 'dig') {
      return site.owner_player_id === player_id
    }
    return this.isActive(site, at)
  }

  /** The site an `explore` on this cell targets: the viewer's private site, then a surfacing site, then a public one. */
  static pickVisibleOnCell(sites: Site[], player_id: string, at: number): Site | null {
    const visible = sites.filter(site => this.isVisibleTo(site, player_id, at))
    const rank = (site: Site) => (site.kind === 'trace' || site.kind === 'dig' ? 0 : site.kind === 'surfacing' ? 1 : 2)
    return [ ...visible ].sort((a, b) => rank(a) - rank(b))[0] ?? null
  }

  /** « Bunker effondré », or the chain's name for the revealed site. */
  static displayName(site: Pick<Site, 'kind' | 'type' | 'chain_id' | 'chain_step'>, content: ExplorationContent): string {
    if (site.kind === 'public') {
      return content.site_types.get(site.type as never)?.name ?? 'Site d\'intérêt'
    }
    if (site.kind === 'surfacing') {
      return 'Site de fouille'
    }
    const chain = site.chain_id ? content.chains.get(site.chain_id) : undefined
    const previous = chain?.steps.find(step => step.step === (site.chain_step ?? 0) - 1)
    return previous?.site_name ?? (site.kind === 'dig' ? 'Site de fouille' : 'Piste')
  }

  static snapshot(site: Site, content: ExplorationContent): SiteSnapshot {
    return {
      kind: site.kind,
      type: site.type,
      name: this.displayName(site, content),
      tier: site.tier,
      coordinates: site.coordinates,
      chain_id: site.chain_id,
      chain_step: site.chain_step,
    }
  }

  static directionLabel(direction: keyof typeof DIRECTION_LABEL): string {
    return DIRECTION_LABEL[direction]
  }
}
