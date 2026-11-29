import React from 'react'
import ReactDOM from 'react-dom/client'
import { RouterProvider } from '@tanstack/react-router'
import { QueryClientProvider } from '@tanstack/react-query'
import { ReactQueryDevtools } from '@tanstack/react-query-devtools'

import { router } from './router'
import { queryClient } from '#helpers/query-client'
import { AuthProvider } from '#auth/context'
import { LocationProvider } from '#location/context'
import { startClientErrorBuffer } from '#communication/bug-report/error-buffer'

import './index.css'

// Slice 063: the last client errors of the session, attached to bug reports.
startClientErrorBuffer()

const root = ReactDOM.createRoot(
  document.getElementById('root') as HTMLElement
)

root.render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <LocationProvider>
          <RouterProvider router={router} />
        </LocationProvider>
      </AuthProvider>
      <ReactQueryDevtools initialIsOpen={false} />
    </QueryClientProvider>
  </React.StrictMode>
)
