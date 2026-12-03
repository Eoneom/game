import { Fetcher } from '../../fetcher'
import { WorldGetCellsRequest, WorldGetCellsResponse } from './get-cells'
import { WorldTerrainResponse } from './terrain'
import { WorldExplorationResponse } from './exploration'
import { WorldMarkersRequest, WorldMarkersResponse } from './markers'
import { WorldTargetsResponse } from './targets'
import { WorldIntelResponse } from './intel'
import { WorldWreckageResponse } from './wreckage'
import { WorldSitesResponse } from './sites'
import { WorldSightingsResponse } from './sightings'
import { WorldTerritoryResponse } from './territory'
import { WorldTerritoryPassageResponse } from './territory-passage'

const boundsParams = (bounds: WorldMarkersRequest): URLSearchParams => new URLSearchParams({
  min_x: String(bounds.min_x),
  max_x: String(bounds.max_x),
  min_y: String(bounds.min_y),
  max_y: String(bounds.max_y)
})

export class WorldEndpoint {
  private fetcher: Fetcher

  constructor({ fetcher }: { fetcher: Fetcher }) {
    this.fetcher = fetcher
  }

  public async getCells(token: string, bounds: WorldGetCellsRequest): Promise<WorldGetCellsResponse> {
    const params = boundsParams(bounds)
    if (bounds.detail) {
      params.set('detail', bounds.detail)
    }
    return this.fetcher.get(`/world/cells?${params.toString()}`, { token })
  }

  /**
   * Always revalidated (a 304 when unchanged): before slice 055 the terrain was cached for a day without asking, so a
   * browser could keep drawing an old world after a database reset.
   */
  public async getTerrain(token: string): Promise<WorldTerrainResponse> {
    return this.fetcher.get('/world/terrain', { token, cache: 'no-cache' })
  }

  public async getExploration(token: string): Promise<WorldExplorationResponse> {
    return this.fetcher.get('/world/exploration', { token })
  }

  public async getMarkers(token: string, bounds: WorldMarkersRequest): Promise<WorldMarkersResponse> {
    return this.fetcher.get(`/world/markers?${boundsParams(bounds).toString()}`, { token })
  }

  public async getTargets(token: string): Promise<WorldTargetsResponse> {
    return this.fetcher.get('/world/targets', { token })
  }

  /** Cells where the viewer knows of wreckage (slice 048). */
  public async getWreckage(token: string): Promise<WorldWreckageResponse> {
    return this.fetcher.get('/world/wreckage', { token })
  }

  /** Sites of interest visible to the viewer (slice 049). */
  public async getSites(token: string): Promise<WorldSitesResponse> {
    return this.fetcher.get('/world/sites', { token })
  }

  /** Foreign troops in view (slice 064 §7). */
  public async getSightings(token: string): Promise<WorldSightingsResponse> {
    return this.fetcher.get('/world/sightings', { token })
  }

  /** Claimed cells in bounds the viewer may see (slice 065), run-length encoded by row. */
  public async territory(token: string, bounds: WorldMarkersRequest): Promise<WorldTerritoryResponse> {
    return this.fetcher.get(`/world/territory?${boundsParams(bounds).toString()}`, { token })
  }

  /** « Voir sur la carte » of a passage alert (slice 065): the movement's current cell while it is on the viewer's land. */
  public async territoryPassage(token: string, movement_id: string): Promise<WorldTerritoryPassageResponse> {
    return this.fetcher.get(`/world/territory/passage/${encodeURIComponent(movement_id)}`, { token })
  }

  public async getIntel(token: string, coordinates: { x: number, y: number }): Promise<WorldIntelResponse> {
    return this.fetcher.get(`/world/intel?x=${coordinates.x}&y=${coordinates.y}`, { token })
  }
}
