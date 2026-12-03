import React from 'react'
import classNames from 'classnames'

interface Props {
  /** `centred` holds one form in the middle (login, signup); `page` lays out the landing page from the top (slice 069). */
  layout?: 'centred' | 'page'
  /** The scroll container, so a change of view can bring it back to the top. */
  scrollRef?: React.Ref<HTMLDivElement>
  children: React.ReactNode
}

export const AuthScreen: React.FC<Props> = ({ layout = 'centred', scrollRef, children }) => {
  return (
    // The page itself does not scroll (html, body and #root are `overflow-hidden`): this screen does, so the landing
    // page, the signup form and its faction picture stay reachable on short and small screens.
    <div ref={scrollRef} className="auth-screen relative h-full overflow-y-auto bg-chrome">
      <div
        aria-hidden
        className="pointer-events-none fixed inset-0 opacity-40"
        style={{
          backgroundImage:
            'linear-gradient(180deg, rgba(44,36,30,0.72), rgba(53,44,36,0.86)), var(--background-image-tex-metal)',
          backgroundSize: 'auto, 160px',
        }}
      />
      <div
        className={classNames(
          'relative min-h-full',
          layout === 'centred' && 'flex items-center justify-center p-4 sm:p-6'
        )}
      >
        {children}
      </div>
    </div>
  )
}

/** « ← Découvrir le jeu » (slice 069): leaves the login or signup form for the landing page. */
export const AuthBackLink: React.FC<{ onClick: () => void }> = ({ onClick }) => (
  <p className="m-0 text-meta">
    <button
      type="button"
      className="cursor-pointer border-0 bg-transparent p-0 text-amber underline-offset-4 hover:underline"
      onClick={onClick}
    >
      <span aria-hidden>← </span>
      Découvrir le jeu
    </button>
  </p>
)
