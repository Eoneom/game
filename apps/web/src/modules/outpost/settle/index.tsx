import { TroopRole, troop_role } from '@eoneom/api-client'
import React, { useMemo, useState } from 'react'

import { useListOutpostTroops } from '#troop/hooks'
import { Button } from '#ui/button'

interface Props {
  outpostId: string
  onSettle: (cityName: string) => void
}

export const OutpostSettle: React.FC<Props> = ({ outpostId, onSettle }) => {
  const [ cityName, setCityName ] = useState('')
  const { data: troops = [] } = useListOutpostTroops(outpostId)

  const founder = useMemo(() => {
    return troops.find(troop => troop_role[troop.code] === TroopRole.FOUNDER)
  }, [ troops ])

  const disabled = useMemo(() => {
    return (founder?.count ?? 0) === 0
  }, [ founder ])

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!cityName) return
    onSettle(cityName)
  }

  const handleCityNameChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    setCityName(event.target.value)
  }

  // Labelled field and a themed submit button (accessibility pass): the bare inputs had no name for screen readers.
  return <form onSubmit={handleSubmit} className="flex flex-wrap items-end gap-2">
    <label className="flex min-w-0 flex-1 flex-col gap-1">
      <span className="field-label">Nom de la ville</span>
      <input
        type="text"
        className="field-input"
        disabled={disabled}
        value={cityName}
        onChange={handleCityNameChange}
      />
    </label>
    <Button type="submit" disabled={disabled}>Coloniser</Button>
  </form>
}
