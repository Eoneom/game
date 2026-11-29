import {
  BUG_REPORT_CONTEXT_MAX_BYTES,
  BUG_REPORT_SERVER_CONTEXT_RESERVE_BYTES,
  GAME_LETTER_SENDER_NAME
} from '#core/bug-report/constant'
import { BugReportError } from '#core/bug-report/error'
import {
  BugReportService,
  jsonByteLength,
  sanitizePage,
  stripStack
} from '#core/bug-report/service'
import { BugReportOutcome } from '#core/bug-report/value'

const validContext = {
  page: '/city/abc/base/building?detail=building:solar_panel',
  build_id: 'f16bca4c',
  user_agent: 'Mozilla/5.0',
  viewport: {
    width: 1920,
    height: 1080,
    pixel_ratio: 1
  },
  language: 'fr-FR',
  client_errors: [
    {
      at: 1,
      kind: 'api',
      message: 'PUT /building/upgrade → building:not-enough-resources'
    }
  ],
  occurred_at: 1000,
}

describe('BugReportService', () => {
  describe('normalizeDescription', () => {
    it('trims and accepts 10 to 2 000 characters', () => {
      expect(BugReportService.normalizeDescription('  La carte est vide  ')).toBe('La carte est vide')
      expect(BugReportService.normalizeDescription('x'.repeat(2000))).toHaveLength(2000)
    })

    it.each([
      [
        undefined,
        BugReportError.DESCRIPTION_TOO_SHORT
      ],
      [
        42,
        BugReportError.DESCRIPTION_TOO_SHORT
      ],
      [
        '   court   ',
        BugReportError.DESCRIPTION_TOO_SHORT
      ],
      [
        'x'.repeat(2001),
        BugReportError.DESCRIPTION_TOO_LONG
      ],
    ])('refuses %j', (description, error) => {
      expect(() => BugReportService.normalizeDescription(description)).toThrow(error)
    })
  })

  describe('normalizeNote and assertOutcome', () => {
    it('keeps an optional note up to 1 000 characters', () => {
      expect(BugReportService.normalizeNote(undefined)).toBeNull()
      expect(BugReportService.normalizeNote('   ')).toBeNull()
      expect(BugReportService.normalizeNote(' Merci ')).toBe('Merci')
      expect(() => BugReportService.normalizeNote('x'.repeat(1001))).toThrow(BugReportError.NOTE_TOO_LONG)
    })

    it('accepts the five outcomes only', () => {
      expect(BugReportService.assertOutcome('fixed')).toBe(BugReportOutcome.FIXED)
      expect(() => BugReportService.assertOutcome('solved')).toThrow(BugReportError.OUTCOME_INVALID)
    })
  })

  describe('stripStack', () => {
    it('drops V8 and Firefox stack lines and cuts to 300 characters', () => {
      expect(stripStack('TypeError: x is undefined\n    at foo (app.js:1:2)\n    at bar (app.js:3:4)')).toBe('TypeError: x is undefined')
      expect(stripStack('boom\nfoo@https://eoneom/app.js:1:2')).toBe('boom')
      expect(stripStack('y'.repeat(400))).toHaveLength(300)
    })
  })

  describe('sanitizePage', () => {
    it('keeps the path and the search params but drops secrets and the hash', () => {
      expect(sanitizePage('/inbox/mail?detail=mail:1&token=abc&Password=x#top')).toBe('/inbox/mail?detail=mail%3A1')
      expect(sanitizePage('/ranking')).toBe('/ranking')
    })
  })

  describe('sanitizeClientContext', () => {
    it('keeps the known fields as sent', () => {
      expect(BugReportService.sanitizeClientContext(validContext)).toEqual({
        ...validContext,
        page: '/city/abc/base/building?detail=building%3Asolar_panel',
      })
    })

    it('coerces missing or malformed fields', () => {
      expect(BugReportService.sanitizeClientContext('nope')).toEqual({
        page: '',
        build_id: '',
        user_agent: '',
        viewport: null,
        language: '',
        client_errors: [],
        occurred_at: null,
      })
    })

    it('keeps the last 10 client errors without stack, 300 characters each, and refuses server fields', () => {
      const context = BugReportService.sanitizeClientContext({
        client_errors: Array.from({ length: 14 }, (_, index) => ({
          at: index,
          kind: index % 2 ? 'rejection' : 'weird',
          message: `${'m'.repeat(320)}\n    at stack (file.js:1:1)`,
        })),
        server: { location: 'forged' },
        truncated: false,
      })
      expect(context.client_errors).toHaveLength(10)
      expect(context.client_errors?.[0].at).toBe(4)
      expect(context.client_errors?.[0].kind).toBe('error')
      expect(context.client_errors?.[1].kind).toBe('rejection')
      expect(context.client_errors?.every(entry => entry.message.length === 300 && !entry.message.includes('at stack'))).toBe(true)
      expect(context.server).toBeUndefined()
      expect(context.truncated).toBeUndefined()
    })

    it('keeps unknown fields while they fit', () => {
      expect(BugReportService.sanitizeClientContext({
        ...validContext,
        theme: 'dark'
      }).theme).toBe('dark')
    })

    it('truncates a context over the cap instead of rejecting it', () => {
      const context = BugReportService.sanitizeClientContext({
        ...validContext,
        big: Array.from({ length: 200 }, () => 'z'.repeat(500)),
        client_errors: Array.from({ length: 10 }, (_, index) => ({
          at: index,
          kind: 'error',
          message: '😀'.repeat(150)
        })),
      })
      expect(context.truncated).toBe(true)
      expect(context.big).toBeUndefined()
      expect(context.page).toBe('/city/abc/base/building?detail=building%3Asolar_panel')
      expect(jsonByteLength(context)).toBeLessThanOrEqual(BUG_REPORT_CONTEXT_MAX_BYTES - BUG_REPORT_SERVER_CONTEXT_RESERVE_BYTES)
      // The newest errors are the ones kept.
      expect(context.client_errors?.at(-1)?.at).toBe(9)
    })

    it('adds the server fields within 16 KB', () => {
      const client = BugReportService.sanitizeClientContext(validContext)
      const stored = BugReportService.withServerContext(client, {
        location: null,
        server_version: 'abc'
      })
      expect(stored.server).toEqual({
        location: null,
        server_version: 'abc'
      })
      expect(jsonByteLength(stored)).toBeLessThanOrEqual(BUG_REPORT_CONTEXT_MAX_BYTES)
    })
  })

  describe('locationOfPage', () => {
    it('reads a city or outpost id from the page', () => {
      expect(BugReportService.locationOfPage('/city/0b5b2a49-0f7c-4a5e-9a39-7c0c1a2b3c4d/base/building')).toEqual({
        kind: 'city',
        id: '0b5b2a49-0f7c-4a5e-9a39-7c0c1a2b3c4d'
      })
      expect(BugReportService.locationOfPage('/outpost/0B5B2A49-0F7C-4A5E-9A39-7C0C1A2B3C4D?x=1')).toEqual({
        kind: 'outpost',
        id: '0b5b2a49-0f7c-4a5e-9a39-7c0c1a2b3c4d'
      })
      expect(BugReportService.locationOfPage('/ranking')).toBeNull()
    })
  })

  describe('firstLine', () => {
    it('takes the first non-blank line, cut for the list', () => {
      expect(BugReportService.firstLine('\n  La carte est vide\nDétails')).toBe('La carte est vide')
      expect(BugReportService.firstLine('x'.repeat(300))).toHaveLength(140)
    })
  })

  describe('buildClosingLetter', () => {
    it('writes the subject, date, excerpt, outcome sentence and note', () => {
      const letter = BugReportService.buildClosingLetter({
        description: 'a'.repeat(250),
        created_at: Date.UTC(2026, 10, 29, 12),
        outcome: BugReportOutcome.FIXED,
        note: 'Merci pour le signalement.'
      })
      expect(letter.subject).toBe('Votre rapport de bug : Corrigé')
      expect(letter.body).toContain('29 novembre 2026')
      expect(letter.body).toContain(`« ${'a'.repeat(200)}… »`)
      expect(letter.body).toContain('Issue : Corrigé. Le problème est corrigé dans la dernière version : rechargez le jeu si ce n\'est pas déjà fait.')
      expect(letter.body).toContain('Note de l\'équipe :\nMerci pour le signalement.')
      expect(letter.body.endsWith(GAME_LETTER_SENDER_NAME)).toBe(true)
    })

    it('has no note paragraph without a note', () => {
      const letter = BugReportService.buildClosingLetter({
        description: 'Court mais valide',
        created_at: 0,
        outcome: BugReportOutcome.WONT_FIX,
        note: null
      })
      expect(letter.subject).toBe('Votre rapport de bug : Ne sera pas corrigé')
      expect(letter.body).toContain('« Court mais valide »')
      expect(letter.body).not.toContain('Note de')
    })
  })
})
