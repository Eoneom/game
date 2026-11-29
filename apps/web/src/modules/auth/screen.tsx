import React from 'react'

interface Props {
  children: React.ReactNode
}

export const AuthScreen: React.FC<Props> = ({ children }) => {
  return (
    // The page itself does not scroll (html, body and #root are `overflow-hidden`): this screen does, so the signup
    // form and its faction picture stay reachable on short and small screens.
    <div className="auth-screen relative h-full overflow-y-auto bg-chrome">
      <div
        aria-hidden
        className="pointer-events-none fixed inset-0 opacity-40"
        style={{
          backgroundImage:
            'linear-gradient(180deg, rgba(44,36,30,0.72), rgba(53,44,36,0.86)), var(--background-image-tex-metal)',
          backgroundSize: 'auto, 160px',
        }}
      />
      <div className="relative flex min-h-full items-center justify-center p-4 sm:p-6">
        {children}
      </div>
    </div>
  )
}
