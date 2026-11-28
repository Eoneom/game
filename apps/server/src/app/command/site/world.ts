import { Factory } from '#adapter/factory'
import { WorldCellCache } from '#app/query/world/world-cells'
import { SiteService } from '#core/site/service'
import { SiteWorld } from '#core/site/placement'
import type { Site } from '#core/site/type'
import type { Coordinates } from '#core/world/value/coordinates'
import { WORLD_SIZE } from '#core/world/constant/size'

/** Grid of the whole world for site placement (slice 049): cells, settlements and every site. */
export async function loadSiteWorld({ at }: { at: number }): Promise<{ world: SiteWorld, sites: Site[] }> {
  const repository = Factory.getRepository()
  const [
    {
      cells, by_id 
    },
    cities,
    outposts,
    sites,
  ] = await Promise.all([
    WorldCellCache.get(repository),
    repository.city.listAll(),
    repository.outpost.listInBounds({
      min_x: 1,
      max_x: WORLD_SIZE,
      min_y: 1,
      max_y: WORLD_SIZE,
    }),
    repository.site.listAll(),
  ])
  const city_coordinates = cities
    .map(city => by_id.get(city.cell_id)?.coordinates)
    .filter((coordinates): coordinates is Coordinates => coordinates !== undefined)
  const world = new SiteWorld({
    cells,
    city_coordinates,
    outpost_coordinates: outposts.map(outpost => outpost.coordinates),
    site_coordinates: sites.map(site => site.coordinates),
    public_site_coordinates: sites.filter(site => site.kind === 'public' && SiteService.isActive(site, at)).map(site => site.coordinates),
  })
  return {
    world,
    sites,
  }
}
