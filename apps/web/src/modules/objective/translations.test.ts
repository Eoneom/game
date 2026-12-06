import { describe, expect, it } from 'vitest'

import {
  achievementName,
  completionToastText,
  expiresInLabel,
  guideStepTitle,
  isObjectiveTab,
  objectiveTitle,
  stepLabel,
  taskDescription,
} from './translations'

describe('objective copy (slice 052)', () => {
  it.each([
    [ 'task_build', 5, 'Terminez 5 niveaux de bâtiments' ],
    [ 'task_research', 3, 'Terminez 3 niveaux de technologies' ],
    [ 'task_research', 1, 'Terminez un niveau de technologie' ],
    [ 'task_recruit', 50, 'Recrutez 50 unités' ],
    [ 'task_fortify', 4, 'Construisez 4 défenses' ],
    [ 'task_explore', 2, 'Terminez 2 explorations' ],
    [ 'task_sites', 2, 'Explorez 2 sites d\'intérêt' ],
    [ 'task_sites', 1, 'Explorez un site d\'intérêt' ],
    [ 'task_transport', 3, 'Livrez 3 transports' ],
    [ 'task_trade', 2, 'Concluez 2 échanges à la Bourse' ],
    [ 'task_trade', 1, 'Concluez un échange à la Bourse' ],
    [ 'task_spy', 2, 'Réussissez 2 missions d\'espionnage' ],
    [ 'task_spy', 1, 'Réussissez une mission d\'espionnage' ],
    [ 'task_raid', 2, 'Gagnez 2 attaques' ],
    [ 'task_raid', 1, 'Gagnez une attaque' ],
    [ 'task_solidarity', 2, 'Envoyez 2 renforts à vos alliés' ],
    [ 'task_solidarity', 1, 'Envoyez un renfort à un allié' ],
    [ 'task_salvage', 300, 'Récupérez 300 ressources d\'épaves' ],
    [ 'task_unknown', 1, '' ],
  ])('describes %s for a target of %i', (code, target, text) => {
    expect(taskDescription(code, target)).toBe(text)
  })

  it('formats thousands in the targets', () => {
    expect(taskDescription('task_loot', 12_000)).toMatch(/^Pillez 12\s000 ressources$/)
  })

  it('falls back to the code for an unknown guide step or achievement', () => {
    expect(guideStepTitle('guide_unknown')).toBe('guide_unknown')
    expect(achievementName('unknown_feat')).toBe('unknown_feat')
    expect(achievementName('builder')).toBe('Bâtisseur')
  })

  it('titles every kind of objective', () => {
    expect(objectiveTitle({ kind: 'daily', code: 'task_trade', story: null })).toBe('Commerce')
    expect(objectiveTitle({ kind: 'weekly', code: 'task_unknown', story: null })).toBe('task_unknown')
    expect(objectiveTitle({ kind: 'story', code: 'lore_x', story: { title: 'Le dernier signal' } })).toBe('Le dernier signal')
    expect(objectiveTitle({ kind: 'story', code: 'lore_x', story: null })).toBe('lore_x')
    expect(objectiveTitle({ kind: 'reward', code: 'ash_night', story: null })).toBe('Nuit des cendres — récompense')
    expect(objectiveTitle({ kind: 'reward', code: 'merchant_caravan', story: null })).toBe('Récompense d\'événement')
    expect(objectiveTitle({ kind: 'guide', code: 'guide_unknown', story: null })).toBe('guide_unknown')
  })

  it('writes the toast of a story without a known title and of a weekly task', () => {
    expect(completionToastText({ kind: 'story', code: 'lore_x', tier: null })).toBe('Quête accomplie')
    expect(completionToastText({ kind: 'weekly', code: 'task_raid', tier: null })).toBe('Tâche accomplie : Raid')
  })

  it('counts down the expiry in minutes under an hour, in rounded-up hours above', () => {
    expect(expiresInLabel(10_000)).toBe('Expire dans 1 min')
    expect(expiresInLabel(25 * 60_000)).toBe('Expire dans 25 min')
    expect(expiresInLabel(90 * 60_000)).toBe('Expire dans 2 h')
  })

  it('labels the steps and recognises the tabs', () => {
    expect(stepLabel(9, 25)).toBe('Étape 9 / 25')
    expect(isObjectiveTab('tasks')).toBe(true)
    expect(isObjectiveTab('nope')).toBe(false)
  })
})
