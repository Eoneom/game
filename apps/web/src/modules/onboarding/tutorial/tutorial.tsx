import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate, useRouterState } from '@tanstack/react-router'
import { TUTORIAL_STEP_COUNT, type GuideStepCode, type TutorialOutcome } from '@eoneom/api-client'

import { useLocation } from '#location/context'
import { useGetCity, useListCities } from '#city/hooks'
import { useObjectiveOverview } from '#objective/hooks'
import { guideLink } from '#objective/guide-tab'
import { GUIDE_STEP_COPY, guideStepTitle } from '#objective/translations'
import { useCloseTutorial, useOnboarding } from '#onboarding/hooks'
import { ONBOARDING_COPY } from '#onboarding/translations'
import { holeOf, isShowable, placeBubble, type BubblePlacement, type Rect } from '#onboarding/tutorial/placement'
import { readAnchor, TUTORIAL_STEPS } from '#onboarding/tutorial/steps'
import {
  isAutoHandled,
  markAutoHandled,
  startTutorial,
  stopTutorial,
  useTutorialRun,
  type TutorialRun,
} from '#onboarding/tutorial/store'
import { useDialogFocus } from '#ui/dialog-focus'
import { useShell } from '#ui/shell/detail-panel'

/** The automatic start waits this long after the city has data: the panel has slid in, the counters are filled. */
export const TUTORIAL_START_DELAY_MS = 600
/** A step waits this long for its anchor, then is skipped in the direction of travel. */
export const ANCHOR_WAIT_MS = 1500
const ANCHOR_POLL_MS = 100
/** While a step is shown, its anchor is checked this often (moves, disappearance). */
const ANCHOR_TRACK_MS = 400
/** A modal dialog (bug report) or the Journal opening page (slice 059) postpones the automatic start. */
const BLOCKING = '[role="dialog"][aria-modal="true"]:not(.tutorial-bubble), #journal-carnet-title'
const BUBBLE_WIDTH = 360

type ShellNavigate = (options: { to: string, params?: Record<string, string>, search?: Record<string, string>, replace?: boolean }) => void

const viewport = () => ({ width: window.innerWidth, height: window.innerHeight })

const prefersReducedMotion = (): boolean =>
  typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

const trim = (pathname: string): string => (pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname)

/**
 * Automatic start (slice 066 §5.1): once per session for a `pending` tutorial, on the city dashboard (the tutorial first
 * goes there, `replace`), 600 ms after the city has data, never over a modal dialog or the Journal opening page.
 */
const useAutoStart = (running: boolean): void => {
  const { data } = useOnboarding()
  const { cityId } = useLocation()
  const { data: cities } = useListCities()
  const targetCity = cityId ?? cities?.cities[0]?.id ?? null
  const { data: city } = useGetCity(targetCity)
  const pathname = useRouterState({ select: state => state.location.pathname })
  const navigate = useNavigate() as unknown as ShellNavigate
  const pending = data?.tutorial.state === 'pending'
  const hasCity = Boolean(city)

  useEffect(() => {
    if (!pending || running || isAutoHandled() || !targetCity) return
    const dashboard = `/city/${targetCity}/base`
    const path = trim(pathname)
    if (path !== dashboard && path !== `/city/${targetCity}`) {
      navigate({ to: dashboard, replace: true })
      return
    }
    if (!hasCity) return
    let timer: ReturnType<typeof setTimeout>
    const attempt = () => {
      if (document.querySelector(BLOCKING)) {
        timer = setTimeout(attempt, 500)
        return
      }
      markAutoHandled()
      startTutorial('auto')
    }
    timer = setTimeout(attempt, TUTORIAL_START_DELAY_MS)
    return () => clearTimeout(timer)
  }, [ pending, running, targetCity, pathname, hasCity, navigate ])
}

const buttonClass = 'cursor-pointer rounded-sm border px-3 py-1 font-display text-meta font-semibold'

/**
 * One run of « Premiers pas » (slice 066 §5.3): a full-screen overlay that dims everything but a hole around the step's
 * anchor and catches every pointer event, and the framed bubble (`role="dialog"`, focus on its title, Tab trapped,
 * Escape = « Passer », arrows = « Suivant » / « Précédent »). A missing anchor skips its step.
 */
const TutorialOverlay: React.FC<{ run: TutorialRun }> = ({ run }) => {
  const shell = useShell()
  const occludedLeft = shell?.occludedLeft ?? 0
  const navigate = useNavigate() as unknown as ShellNavigate
  const { cityId } = useLocation()
  const { data: overview } = useObjectiveOverview()
  const { mutate: closeTutorial } = useCloseTutorial()
  const [ index, setIndex ] = useState(0)
  const [ rect, setRect ] = useState<Rect | null>(null)
  const [ placement, setPlacement ] = useState<BubblePlacement | null>(null)
  const direction = useRef<1 | -1>(1)
  const lastShown = useRef<number | null>(null)
  const closed = useRef(false)
  const bubbleRef = useRef<HTMLDivElement>(null)
  const titleRef = useRef<HTMLHeadingElement>(null)
  const reduced = prefersReducedMotion()

  const current = overview?.guide && !overview.guide.finished ? overview.guide.current : null
  const step = TUTORIAL_STEPS[index]

  const close = useCallback((outcome: TutorialOutcome, stepNumber: number, follow = false) => {
    if (closed.current) return
    closed.current = true
    // A failed POST still closes for the session; the state stays `pending` and it shows again at the next load.
    if (run.mode === 'auto') closeTutorial({ outcome, step: stepNumber })
    stopTutorial()
    if (!follow) return
    const copy = current ? GUIDE_STEP_COPY[current.code as GuideStepCode] : undefined
    // Slice 078: the step's first target not reached opens in its detail.
    const link = copy && current ? guideLink(copy.link, cityId, current.targets) : null
    navigate(link ? { to: link.to, params: link.params, search: link.search } : { to: '/objectives' })
  }, [ run.mode, closeTutorial, current, cityId, navigate ])

  /** Leaves step `from` in `towards`; past the end, the run closes (step 0 when nothing could be shown). */
  const move = useCallback((from: number, towards: 1 | -1) => {
    const next = from + towards
    if (next >= TUTORIAL_STEPS.length) {
      close('completed', lastShown.current === null ? 0 : lastShown.current + 1)
      return
    }
    if (next < 0) {
      // Nothing shown before: go forward again from the step that was shown, or from the start.
      direction.current = 1
      if (lastShown.current === null) setIndex(0)
      else if (lastShown.current === from) setRect(null)
      else setIndex(lastShown.current)
      return
    }
    direction.current = towards
    setRect(null)
    setIndex(next)
  }, [ close ])

  const skipMissing = useCallback((from: number) => move(from, direction.current), [ move ])

  // Wait for the step's anchor, then follow it (resize, scroll, size changes); a lost anchor skips the step.
  useEffect(() => {
    if (rect) return
    const started = Date.now()
    let timer: ReturnType<typeof setTimeout>
    const poll = () => {
      const anchor = readAnchor(step, occludedLeft)
      if (anchor && isShowable(anchor.rect, viewport())) {
        lastShown.current = index
        setRect(anchor.rect)
        return
      }
      if (Date.now() - started >= ANCHOR_WAIT_MS) {
        skipMissing(index)
        return
      }
      timer = setTimeout(poll, ANCHOR_POLL_MS)
    }
    poll()
    return () => clearTimeout(timer)
  }, [ index, rect, step, occludedLeft, skipMissing ])

  const shown = rect !== null
  useEffect(() => {
    if (!shown) return
    const refresh = () => {
      const anchor = readAnchor(step, occludedLeft)
      if (!anchor || !isShowable(anchor.rect, viewport())) {
        skipMissing(index)
        return
      }
      setRect(previous => previous && previous.left === anchor.rect.left && previous.top === anchor.rect.top
        && previous.width === anchor.rect.width && previous.height === anchor.rect.height ? previous : anchor.rect)
    }
    window.addEventListener('resize', refresh)
    window.addEventListener('scroll', refresh, true)
    const element = readAnchor(step, occludedLeft)?.element
    const observer = typeof ResizeObserver === 'function' && element ? new ResizeObserver(refresh) : null
    if (observer && element) observer.observe(element)
    const interval = setInterval(refresh, ANCHOR_TRACK_MS)
    return () => {
      window.removeEventListener('resize', refresh)
      window.removeEventListener('scroll', refresh, true)
      observer?.disconnect()
      clearInterval(interval)
    }
  }, [ shown, index, step, occludedLeft, skipMissing ])

  // Each shown step takes the focus on its title: screen readers read the title, the text and « Étape n sur 6 ».
  useEffect(() => {
    if (shown) titleRef.current?.focus({ preventScroll: true })
  }, [ shown, index ])

  useLayoutEffect(() => {
    if (!rect) return
    const size = { width: Math.min(BUBBLE_WIDTH, window.innerWidth - 32), height: bubbleRef.current?.offsetHeight ?? 0 }
    setPlacement(placeBubble(rect, viewport(), size))
  }, [ rect, index ])

  const skip = useCallback(() => close('skipped', index + 1), [ close, index ])
  const next = useCallback(() => {
    if (index === TUTORIAL_STEPS.length - 1) close('completed', TUTORIAL_STEP_COUNT, true)
    else move(index, 1)
  }, [ close, index, move ])
  const previous = useCallback(() => {
    if (index > 0) move(index, -1)
  }, [ index, move ])

  // Escape (= « Passer ») and the arrows, wherever the focus is: captured before the shell's Escape listener.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        skip()
      } else if (shown && event.key === 'ArrowRight') {
        event.preventDefault()
        next()
      } else if (shown && event.key === 'ArrowLeft') {
        event.preventDefault()
        previous()
      }
    }
    document.addEventListener('keydown', onKeyDown, true)
    return () => document.removeEventListener('keydown', onKeyDown, true)
  }, [ shown, skip, next, previous ])

  const onKeyDown = useDialogFocus(bubbleRef, {
    trap: true,
    onEscape: skip,
    returnFocusTo: () => (run.opener?.isConnected ? run.opener : document.querySelector<HTMLElement>('[data-dock-entry="objectives"]')),
  })

  const hole = rect ? holeOf(rect) : null
  const text = step.text({ guideTitle: current ? guideStepTitle(current.code) : null })

  return createPortal(
    <div className="tutorial-overlay fixed inset-0 z-[60]" data-motion={reduced ? 'reduce' : undefined} data-step={index + 1}>
      {hole ? (
        <div aria-hidden className="tutorial-hole" style={{ left: hole.left, top: hole.top, width: hole.width, height: hole.height }} />
      ) : (
        <div aria-hidden className="tutorial-dim absolute inset-0" />
      )}
      <div
        ref={bubbleRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="tutorial-title"
        aria-describedby="tutorial-text tutorial-step"
        aria-hidden={shown ? undefined : true}
        className="tutorial-bubble frame frame--compact absolute flex flex-col"
        style={{
          left: placement?.left ?? 16,
          top: placement?.top ?? 16,
          width: BUBBLE_WIDTH,
          maxWidth: 'calc(100vw - 32px)',
          maxHeight: 'calc(100vh - 32px)',
          visibility: shown && placement ? 'visible' : 'hidden',
        }}
        onKeyDown={onKeyDown}
      >
        <h2 ref={titleRef} id="tutorial-title" tabIndex={-1} className="frame-title m-0 px-4 py-2">{step.title}</h2>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
          <p id="tutorial-text" className="m-0 text-body text-ink">{text}</p>
          <p id="tutorial-step" className="m-0 mt-2 font-mono text-caption text-label">{ONBOARDING_COPY.stepOf(index + 1, TUTORIAL_STEP_COUNT)}</p>
        </div>
        <div className="flex items-center gap-2 border-t border-rust/50 px-4 py-2">
          <button type="button" className={`${buttonClass} border-transparent text-label hover:text-amber`} onClick={skip}>
            {ONBOARDING_COPY.skip}
          </button>
          <span className="ml-auto" />
          {index > 0 ? (
            <button type="button" className={`${buttonClass} border-rust/60 text-amber-dim hover:text-amber`} onClick={previous}>
              {ONBOARDING_COPY.previous}
            </button>
          ) : null}
          <button type="button" className={`${buttonClass} border-amber bg-chrome-3 text-amber hover:bg-plate`} onClick={next}>
            {index === TUTORIAL_STEPS.length - 1 ? ONBOARDING_COPY.start : ONBOARDING_COPY.next}
          </button>
        </div>
      </div>
    </div>,
    document.body
  )
}

/** Mounted once by the shell: the automatic start, and the overlay of the running tutorial. */
export const TutorialController: React.FC = () => {
  const run = useTutorialRun()
  useAutoStart(run !== null)
  return run ? <TutorialOverlay key={run.id} run={run} /> : null
}
