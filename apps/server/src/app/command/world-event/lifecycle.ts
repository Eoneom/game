import { Factory } from '#app/factory'
import { runCommand } from '#command/run'
import {
  announce,
  emitWorldEventUpdated,
  scheduleTransitionsAfterCommit,
  storyText,
  worldEventScale,
} from '#app/command/world-event/shared'
import {
  cancelHorde,
  finishHorde,
  startHorde,
} from '#app/command/world-event/horde'
import {
  refundClearings,
  releaseMist,
  startEnvironment,
} from '#app/command/world-event/environment'
import {
  announceCaravan,
  endConvoy,
  endRelicSurfacing,
  startConvoy,
  startRelicSurfacing,
} from '#app/command/world-event/opportunity'
import { startStory } from '#app/command/world-event/story'
import {
  announcedMessage,
  cancelledMessage,
  finishedMessage,
  startedMessage,
} from '#core/world-event/announcement'
import type { WorldEventStatus } from '#core/world-event/constant/code'
import { WorldEventError } from '#core/world-event/error'
import { waveAt } from '#core/world-event/horde'
import type { WorldEventRecord } from '#core/world-event/type'

/** Heading of a drifting storm or mist (slice 071), for the announcement copy; `null` when static. */
const driftHeading = (event: WorldEventRecord): number | null => event.params.drift && event.params.drift.speed > 0 ? event.params.drift.heading : null

type HookContext = { event: WorldEventRecord, at: number }

/** Announcement: prices of a caravan, the chat message (except for events announced and started at once). */
async function onAnnounce({
  event,
  at,
}: HookContext): Promise<WorldEventRecord> {
  const ready = event.code === 'merchant_caravan' ? await announceCaravan({
    event,
    at,
  }) : event
  await announce(announcedMessage({
    code: ready.code,
    now: at,
    starts_at: ready.starts_at,
    point: ready.code === 'merchant_caravan' ? ready.point : null,
    region_center: ready.region?.center ?? null,
    heading: driftHeading(ready),
    resource: ready.params.resource,
    story: storyText(ready.code),
  }), at)
  return ready
}

async function onStart({
  event,
  at,
}: HookContext): Promise<WorldEventRecord> {
  switch (event.kind) {
  case 'horde':
    return startHorde({
      event,
      at,
    })
  case 'environment':
    return startEnvironment({
      event,
      at,
    })
  case 'story':
    return startStory({
      event,
      at,
    })
  case 'opportunity':
    if (event.code === 'crashed_convoy') {
      return startConvoy({
        event,
        at,
      })
    }
    if (event.code === 'relic_surfacing') {
      return startRelicSurfacing({
        event,
        at,
      })
    }
    return event
  }
}

async function onFinish({
  event,
  at,
  early,
}: HookContext & { early: boolean }): Promise<void> {
  switch (event.code) {
  case 'ash_night':
    await finishHorde({
      event,
      at,
    })
    return
  case 'crashed_convoy':
    await endConvoy({ event })
    break
  case 'mist':
    await releaseMist({
      event,
      at,
    })
    break
  case 'relic_surfacing':
    if (!early) {
      await endRelicSurfacing({
        event,
        at,
      })
    }
    break
  }
  await announce(finishedMessage({
    code: event.code,
    early,
  }), at)
}

async function onCancel({
  event,
  at,
}: HookContext): Promise<void> {
  if (event.code === 'ash_night') {
    await cancelHorde({ event })
  }
  if (event.code === 'crashed_convoy') {
    await endConvoy({ event })
  }
  if (event.code === 'mist' && event.status === 'active') {
    await releaseMist({
      event,
      at,
    })
  }
  if (event.code === 'radioactive_storm' || event.code === 'mist') {
    await refundClearings({
      event,
      at,
    })
  }
  if (event.code === 'relic_surfacing') {
    await endRelicSurfacing({
      event,
      at,
    })
  }
  if (event.status !== 'scheduled') {
    await announce(cancelledMessage(event.code, storyText(event.code)?.title), at)
  }
}

/**
 * Moves a world event to `to` (slice 053 « Lifecycle »), inside one transaction holding the row lock. Transitions are
 * conditional, so a transition job and the tick never run a hook twice; a transition not yet due is ignored unless
 * `force` (admin « start now » / « end now »). A start that skips the announcement posts the start message only.
 * Returns the status reached (`null` when nothing happened).
 */
export async function transitionWorldEvent({
  world_event_id,
  to,
  at,
  force = false,
  early = false,
}: {
  world_event_id: string
  to: Exclude<WorldEventStatus, 'scheduled'>
  at: number
  force?: boolean
  /** The kind ended early (convoy emptied, relic dug). */
  early?: boolean
}): Promise<WorldEventStatus | null> {
  return runCommand('world-event:transition', async () => {
    const repository = Factory.getRepository()
    const locked = await repository.world_event.getForUpdate(world_event_id)
    if (!locked) {
      throw new Error(WorldEventError.NOT_FOUND)
    }
    let event = locked

    if (to === 'cancelled') {
      if (event.status === 'finished' || event.status === 'cancelled') {
        return null
      }
      await repository.world_event.transition({
        id: event.id,
        from: [ event.status ],
        to: 'cancelled',
        finished_at: at,
      })
      await onCancel({
        event,
        at,
      })
      emitWorldEventUpdated(event, 'cancelled')
      return 'cancelled'
    }

    if (to === 'announced') {
      if (event.status !== 'scheduled' || (!force && at < event.announce_at)) {
        return null
      }
      if (event.starts_at <= at) {
        // Due already: straight to active (the start message stands for the announcement).
        return startNow()
      }
      await repository.world_event.transition({
        id: event.id,
        from: [ 'scheduled' ],
        to: 'announced',
      })
      event = await onAnnounce({
        event: {
          ...event,
          status: 'announced',
        },
        at,
      })
      await repository.world_event.update(event)
      emitWorldEventUpdated(event, 'announced')
      return 'announced'
    }

    if (to === 'active') {
      if ((event.status !== 'scheduled' && event.status !== 'announced') || (!force && at < event.starts_at)) {
        return null
      }
      return startNow()
    }

    // finished
    if (event.status !== 'active' || (!force && !early && at < event.ends_at)) {
      return null
    }
    await repository.world_event.transition({
      id: event.id,
      from: [ 'active' ],
      to: 'finished',
      finished_at: at,
    })
    await onFinish({
      event: {
        ...event,
        status: 'finished',
        finished_at: at,
      },
      at,
      early,
    })
    emitWorldEventUpdated(event, 'finished')
    return 'finished'

    async function startNow(): Promise<WorldEventStatus> {
      const from = event.status
      // An admin « start now » moves the window to now, keeping the duration.
      const shifted = at < event.starts_at
        ? {
          ...event,
          announce_at: Math.min(event.announce_at, at),
          starts_at: at,
          ends_at: at + (event.ends_at - event.starts_at),
        }
        : event
      await repository.world_event.transition({
        id: event.id,
        from: [ from ],
        to: 'active',
      })
      let started: WorldEventRecord = {
        ...shifted,
        status: 'active',
      }
      if (from === 'scheduled' && started.code === 'merchant_caravan') {
        started = await announceCaravan({
          event: started,
          at,
        })
      }
      started = await onStart({
        event: started,
        at,
      })
      await repository.world_event.update(started)
      if (started.status === 'active') {
        await announce(startedMessage({
          code: started.code,
          now: at,
          starts_at: started.starts_at,
          point: started.point,
          region_center: started.region?.center ?? null,
          heading: driftHeading(started),
          resource: started.params.resource,
          story: storyText(started.code),
          first_wave_at: started.kind === 'horde' ? waveAt(started.starts_at, 0, worldEventScale()) : undefined,
        }), at)
      }
      if (shifted !== event) {
        // The finish job was planned for the old end.
        scheduleTransitionsAfterCommit(started)
      }
      emitWorldEventUpdated(started, started.status)
      return started.status
    }
  })
}

/**
 * The kind ended early (slice 053 `finish` from slice 050's « Résurgence », `onWreckageEmptied` from slice 048), in
 * the caller's transaction. Unknown, inactive or mismatched events are logged and ignored.
 */
export async function finishWorldEventEarly({
  world_event_id,
  at,
  expected_code,
}: {
  world_event_id: string
  at: number
  expected_code?: WorldEventRecord['code']
}): Promise<void> {
  const event = await Factory.getRepository().world_event.getById(world_event_id)
  if (!event || event.status !== 'active' || (expected_code && event.code !== expected_code)) {
    Factory.getLogger('app:command:world-event').info('early finish ignored', {
      world_event_id,
      status: event?.status ?? null,
    })
    return
  }
  await transitionWorldEvent({
    world_event_id,
    to: 'finished',
    at,
    early: true,
  })
}
