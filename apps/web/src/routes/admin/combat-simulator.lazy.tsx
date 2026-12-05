import React from 'react'
import { createLazyFileRoute } from '@tanstack/react-router'

import { CombatSimulatorPage } from '#admin/combat-simulator/page'

const AdminCombatSimulatorRoute: React.FC = () => {
  return <CombatSimulatorPage />
}

export const Route = createLazyFileRoute('/admin/combat-simulator')({
  component: AdminCombatSimulatorRoute,
})
