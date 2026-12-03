import React from 'react'
import classNames from 'classnames'

import {
  LANDING_ACTIVITIES,
  LANDING_ALPHA,
  LANDING_FACTIONS,
  LANDING_FACTIONS_INTRO,
  LANDING_HERO,
  LANDING_RHYTHM,
  LANDING_TOGETHER,
  LandingPicture,
  LandingPoint,
} from '#auth/landing-content'
import { artImageProps } from '#ui/art-image'
import { Button } from '#ui/button'
import { Frame } from '#ui/frame'

interface Props {
  onSignup: () => void
  onLogin: () => void
}

/** Catalogue pictures are 512 px squares (spec 047); width and height keep their room before they load. */
const ART_SIZE = 512

const Picture: React.FC<{ picture: LandingPicture, displayPx: number, eager?: boolean, className?: string }> = ({
  picture,
  displayPx,
  eager = false,
  className,
}) => (
  <img
    {...artImageProps(picture.src, displayPx)}
    alt={picture.alt}
    width={ART_SIZE}
    height={ART_SIZE}
    loading={eager ? 'eager' : 'lazy'}
    fetchPriority={eager ? 'high' : undefined}
    decoding="async"
    className={classNames('block h-auto w-full object-cover', className)}
  />
)

/** A framed section with its stencilled title plate, like the game's panels (slice 057). */
const LandingSection: React.FC<{ id: string, title: string, children: React.ReactNode }> = ({ id, title, children }) => (
  <Frame as="section" aria-labelledby={id}>
    <h2 id={id} className="frame-title m-0 px-4 py-2 sm:px-6">{title}</h2>
    <div className="flex flex-col gap-6 p-4 sm:p-6">{children}</div>
  </Frame>
)

const Traits: React.FC<{ items: readonly string[] }> = ({ items }) => (
  <ul className="m-0 flex list-none flex-col gap-2 p-0">
    {items.map(item => (
      <li key={item} className="flex gap-2 text-meta text-amber-dim">
        <span aria-hidden className="text-terminal">▸</span>
        <span>{item}</span>
      </li>
    ))}
  </ul>
)

const Points: React.FC<{ items: readonly LandingPoint[], className?: string }> = ({ items, className }) => (
  <ul className={classNames('m-0 grid list-none gap-4 p-0', className)}>
    {items.map(point => (
      <li key={point.title} className="surface-panel-inset flex flex-col gap-2 p-4">
        <h3 className="m-0 text-heading text-amber">{point.title}</h3>
        <p className="m-0 text-body text-ink">{point.text}</p>
      </li>
    ))}
  </ul>
)

const CallToAction: React.FC<Props> = ({ onSignup, onLogin }) => (
  <div className="flex flex-wrap gap-3">
    <Button onClick={onSignup}>Rejoindre l'alpha</Button>
    <Button variant="ghost" onClick={onLogin}>Se connecter</Button>
  </div>
)

/**
 * Landing page (« page d'accueil », slice 069): what logged-out visitors see first. It presents the game and opens the
 * signup or login form of the same screen. Its copy lives in `landing-content.ts`.
 */
export const AuthLanding: React.FC<Props> = ({ onSignup, onLogin }) => (
  <div className="flex min-h-full flex-col">
    <header className="sticky top-0 z-20 border-b border-rust/60 bg-plate">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <p className="m-0 flex items-center gap-2">
          <span className="font-stencil text-title font-normal uppercase tracking-[0.2em] text-amber">Eoneom</span>
          <span className="rounded-sm border border-terminal px-1.5 text-caption uppercase tracking-wider text-terminal">Alpha</span>
        </p>
        <div className="flex items-center gap-2">
          <Button variant="ghost" onClick={onLogin}>Se connecter</Button>
          <Button onClick={onSignup} className="hidden sm:inline-block">S'inscrire</Button>
        </div>
      </div>
    </header>

    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-8 px-4 py-6 sm:gap-10 sm:px-6 sm:py-10">
      <Frame as="section" aria-labelledby="landing-title" className="grid items-center gap-2 lg:grid-cols-[1.15fr_1fr]">
        <div className="flex flex-col gap-4 p-5 sm:p-8">
          <p className="m-0 w-fit rounded-sm border border-terminal px-2 py-1 text-caption uppercase tracking-[0.2em] text-terminal">
            {LANDING_HERO.badge}
          </p>
          <h1
            id="landing-title"
            tabIndex={-1}
            className="m-0 font-stencil text-display font-normal uppercase tracking-[0.25em] text-amber"
          >
            Eoneom
          </h1>
          <p className="m-0 text-title text-ink">{LANDING_HERO.pitch}</p>
          <p className="m-0 text-body text-amber-dim">{LANDING_HERO.setting}</p>
          <CallToAction onSignup={onSignup} onLogin={onLogin} />
          <p className="m-0 text-meta text-label">{LANDING_HERO.note}</p>
        </div>
        <div className="px-5 pb-5 sm:px-8 sm:pb-8 lg:py-8 lg:pl-0">
          <Picture
            picture={LANDING_HERO.picture}
            displayPx={480}
            eager
            className="aspect-square rounded-sm border border-rust/70 lg:aspect-[4/5]"
          />
        </div>
      </Frame>

      <LandingSection id="landing-factions" title="Trois factions jouables">
        <p className="m-0 max-w-3xl text-body text-ink">{LANDING_FACTIONS_INTRO}</p>
        <ul className="m-0 grid list-none gap-6 p-0 md:grid-cols-3">
          {LANDING_FACTIONS.map(faction => (
            <li key={faction.code} className="surface-panel-inset flex flex-col">
              <Picture picture={faction.picture} displayPx={360} className="aspect-[3/2] rounded-t-sm border-b border-rust/60" />
              <div className="flex flex-col gap-3 p-4">
                <h3 className="m-0 font-stencil text-heading font-normal uppercase tracking-[0.14em] text-amber">{faction.name}</h3>
                <p className="m-0 text-body text-ink">{faction.identity}</p>
                <Traits items={faction.traits} />
              </div>
            </li>
          ))}
        </ul>
      </LandingSection>

      <LandingSection id="landing-activities" title="Ce que vous ferez">
        <ul className="m-0 grid list-none gap-6 p-0 sm:grid-cols-2 lg:grid-cols-3">
          {LANDING_ACTIVITIES.map(card => (
            <li key={card.title} className="surface-panel-inset flex flex-col">
              <Picture picture={card.picture} displayPx={360} className="aspect-[16/9] rounded-t-sm border-b border-rust/60" />
              <div className="flex flex-col gap-2 p-4">
                <h3 className="m-0 text-heading text-amber">{card.title}</h3>
                <p className="m-0 text-body text-ink">{card.text}</p>
              </div>
            </li>
          ))}
        </ul>
      </LandingSection>

      <LandingSection id="landing-together" title="Jouer ensemble">
        <div className="grid gap-6 lg:grid-cols-[1fr_2fr] lg:items-start">
          <Picture picture={LANDING_TOGETHER.picture} displayPx={360} className="aspect-[4/3] rounded-sm border border-rust/70 lg:aspect-square" />
          <Points items={LANDING_TOGETHER.points} />
        </div>
      </LandingSection>

      <LandingSection id="landing-rhythm" title="Un monde qui tourne sans vous">
        <Points items={LANDING_RHYTHM} className="md:grid-cols-3" />
      </LandingSection>

      <LandingSection id="landing-alpha" title="Une alpha ouverte">
        <div className="flex max-w-3xl flex-col gap-3">
          {LANDING_ALPHA.map(paragraph => (
            <p key={paragraph} className="m-0 text-body text-ink">{paragraph}</p>
          ))}
        </div>
      </LandingSection>

      <Frame as="section" lit aria-labelledby="landing-final" className="flex flex-col items-start gap-4 p-5 sm:p-8">
        <h2 id="landing-final" className="m-0 font-stencil text-page font-normal uppercase tracking-[0.14em] text-amber">
          Le continent vous attend
        </h2>
        <p className="m-0 text-body text-ink">Choisissez votre faction et fondez votre première ville.</p>
        <CallToAction onSignup={onSignup} onLogin={onLogin} />
      </Frame>
    </main>

    <footer className="border-t border-rust/60 bg-plate">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-4 text-meta text-label sm:px-6">
        <p className="m-0">Eoneom, jeu de stratégie en ligne, en alpha ouverte.</p>
        <button
          type="button"
          className="cursor-pointer border-0 bg-transparent p-0 text-amber underline-offset-4 hover:underline"
          onClick={onLogin}
        >
          Déjà un commandant ? Se connecter
        </button>
      </div>
    </footer>
  </div>
)
