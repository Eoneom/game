import { Factory } from '#adapter/factory'
import { ProductionService } from '#app/service/production'

/**
 * Hourly production of the player over its cities and outposts (slice 052 task rewards): base earnings with energy,
 * technologies and faction, no world event modifier, so an event never shrinks a reward.
 */
export async function hourlyProduction({ player_id }: { player_id: string }): Promise<{ plastic: number, mushroom: number, plasma: number, water: number }> {
  const repository = Factory.getRepository()
  const [
    cities,
    outposts,
  ] = await Promise.all([
    repository.city.list({ player_id }),
    repository.outpost.list({ player_id }),
  ])
  const earnings = await Promise.all([
    ...cities.map(city => ProductionService.getCityEarningsBySecond({
      city_id: city.id,
      player_id,
      world_events: false,
    })),
    ...outposts.map(outpost => ProductionService.getOutpostEarningsBySecond({
      outpost_id: outpost.id,
      world_events: false,
    })),
  ])
  const hourly = {
    plastic: 0,
    mushroom: 0,
    plasma: 0,
    water: 0,
  }
  for (const per_second of earnings) {
    hourly.plastic += per_second.plastic * 3600
    hourly.mushroom += per_second.mushroom * 3600
    hourly.plasma += per_second.plasma * 3600
    hourly.water += per_second.water * 3600
  }
  return hourly
}
