import React from 'react'
import { Outlet, createLazyFileRoute } from '@tanstack/react-router'

import { SharedRoot } from '../../modules/shared/root'

const SharedLayout: React.FC = () => {
  return (
    <SharedRoot>
      <Outlet />
    </SharedRoot>
  )
}

export const Route = createLazyFileRoute('/_shared')({
  component: SharedLayout,
})
