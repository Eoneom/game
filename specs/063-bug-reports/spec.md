# Slice 063 — Bug reports from players

**Status**: Implemented. See [Implementation notes](#implementation-notes) and [Resolved assumptions](#resolved-assumptions).

**Index**: Bug reports from players

## Summary

The alpha is online. Players need a quick way to say « something is wrong » without leaving the game, and the operator needs to read, sort and answer those reports in one place.

- A **« Signaler un bug »** button in the HUD opens a short form: one text field, sent in a few seconds.
- The report carries the **technical context** automatically (page, game version, browser, screen size, recent client errors), so the player only writes what happened.
- Reports are stored in the game database and handled in a new **admin page**. Nothing is public.
- When the operator closes a report, the player receives an **in-game letter** with the outcome and an optional note.

**Depends on**: [`021`](../021-admin-operator-tools/spec.md) (admin gate and console), [`032`](../032-messaging/spec.md) (letters, rate limits), [`057`](../057-game-shell/spec.md) (HUD, radio), [`062`](../062-alpha-hardening/spec.md) (sessions, rate limits, build id).

## Decisions (locked)

| Topic | Decision |
| --- | --- |
| **Destination** | Stored in the game database; read and closed in the admin console. No GitHub issue, no email. |
| **Entry point** | A button in the HUD, always visible while logged in. |
| **Attached context** | Technical context only (no screenshot). |
| **Feedback** | In-game letter when the operator closes the report. |

## Vocabulary (in `CONTEXT.md`)

- **Bug report** (« Rapport de bug »): a player's description of a problem plus its technical context, with a status (`open`, `closed`) and, once closed, an outcome.
- **Outcome** (« Issue »): `fixed` (« Corrigé »), `not_a_bug` (« Pas un bug »), `duplicate` (« Déjà signalé »), `cannot_reproduce` (« Impossible à reproduire »), `wont_fix` (« Ne sera pas corrigé »).

## 1. The form (player)

- **Button**: an icon button « Signaler un bug » in the HUD (bug or flag glyph, label on hover and for screen readers). It opens a small modal (or the detail panel, whichever fits the shell better) over the current page, so the page stays as it was.
- **Fields**:
  - « Que s'est-il passé ? » — required, 10 to 2 000 characters, with a placeholder hinting at what helps (« Ce que vous faisiez, ce que vous attendiez, ce qui s'est passé »).
  - A line listing what is attached automatically (« Page, version du jeu, navigateur et erreurs récentes sont joints »), with a « Voir » toggle that shows the exact context before sending.
- **Send**: « Envoyer ». On success the modal closes and the radio says « Merci, rapport envoyé. » On failure the text stays in the form.
- **Draft**: the text survives closing and reopening the modal until it is sent (kept in memory for the session).

## 2. Technical context (collected by the web client)

| Field | Content |
| --- | --- |
| `page` | Current path and search params (`/city/…?detail=building:…`). No token, no other query secrets. |
| `build_id` | The web build id (`VITE_BUILD_ID`, the deployed commit). |
| `user_agent` | `navigator.userAgent`. |
| `viewport` | Window width × height and device pixel ratio. |
| `language` | `navigator.language`. |
| `client_errors` | The last 10 client errors of the session (uncaught errors, unhandled rejections, failed API calls with their `error_code`), each with time and message, truncated to 300 characters, stack excluded. Collected by a small in-memory ring buffer started at app boot. |
| `occurred_at` | Client time when the form opened. |

The server adds `player_id`, the current city or outpost if the page shows one, `server_version` (the server's own build id when available), and `created_at`.

The whole context is capped at 16 KB; anything larger is truncated, never rejected.

## 3. API

- `POST /api/bug-report` `{ description, context }` → `{ status: 'ok', data: { id } }`. Authenticated player only (system players never report).
  - Errors: `bug-report:description-too-short`, `bug-report:description-too-long`, `request:rate-limited`.
  - Rate limit: 5 reports per hour and 20 per day per player.
- Admin (behind the admin gate of 021):
  - `GET /api/admin/bug-reports?status=open|closed&page=` → list, newest first: id, player name, created_at, first line of the description, page, status, outcome.
  - `GET /api/admin/bug-reports/:id` → full report with context.
  - `POST /api/admin/bug-reports/:id/close` `{ outcome, note? }` (note ≤ 1 000 characters) → closes the report and sends the letter (§5). Closing twice → `bug-report:already-closed`.
  - `POST /api/admin/bug-reports/:id/reopen` → back to `open` (no letter).

## 4. Admin page

- New route in the admin console: `/admin/bug-reports` (« Rapports de bug »), linked from the console navigation, with the count of open reports.
- **List**: open reports first (filter open / closed / all), newest first; each row shows player, date, page, the first line of the description and the build id.
- **Detail**: the full description, the context as readable fields plus collapsible raw JSON, the player (link to the player in existing admin views if any), and a close form: outcome select, optional note, « Clôturer et prévenir le joueur ». Closed reports show the outcome, the note, who closed and when, and a « Rouvrir » button.

## 5. Letter to the player

On close, the player receives a letter in their Courrier (032):

- **Sender**: the game itself, shown as « L'équipe d'Eoneom » (not a player; cannot be replied to or reported).
- **Subject**: « Votre rapport de bug : <outcome label> ».
- **Body**: the date of the report, the first 200 characters of their description, the outcome label with one sentence per outcome (e.g. `fixed`: « Le problème est corrigé dans la dernière version : rechargez le jeu si ce n'est pas déjà fait. »), then the operator's note if any.
- It arrives through the usual WebSocket notification of new letters.

## 6. Persistence

New table `bug_report`: `id`, `player_id` (FK, `ON DELETE CASCADE`), `description`, `context` (jsonb), `status`, `outcome` (nullable), `note` (nullable), `closed_by` (nullable player id), `closed_at` (nullable), `created_at`; index `(status, created_at)`.

Letters from the game need a sender that is not a player: see Assumptions.

## Testing

- Server: validation (lengths, context cap and truncation), rate limits, admin gate on every admin route, close sends exactly one letter with the right subject and body, reopen sends none, `already-closed`.
- Web: the HUD button opens the form, the context preview matches what is sent, the draft survives closing, success shows the radio message, errors are translated; the client error buffer keeps the last 10 and strips stacks; the admin list filters and the close form.

## Out of scope

- Screenshots or screen recordings.
- Creating GitHub issues from reports.
- Players browsing their past reports (the letter is the only feedback).
- Attachments, votes, comments between player and operator.

## Assumptions (as written before implementation)

1. **Letter sender**: `mail.sender_id` is a player today. The implementation either makes it nullable with a « game » sender rendered as « L'équipe d'Eoneom », or adds a dedicated hidden sender; replying to and reporting such letters is disabled either way.
2. **Form placement**: a modal over the current page rather than the detail panel, so the page the player is reporting stays untouched.
3. **Client errors** include failed API calls with their error code, which helps most for game logic bugs; personal data is not expected there, but messages are truncated to 300 characters.
4. **Rate limits** 5 per hour and 20 per day per player.
5. **No notification** to the operator beyond the open count in the admin console (no email or push).

## Resolved assumptions

| # | Choice |
| --- | --- |
| 1 | **`mail.sender_id` made nullable** (no hidden player): `null` = the game, shown as « L'équipe d'Eoneom » (`GAME_LETTER_SENDER_NAME`). Items carry `sender: null` and `from_game: true`. Replying answers `communication:reply-invalid` (new code), reporting `communication:report-invalid`; the web hides both buttons. Such a letter is stored delivered and already deleted on the sender side, so it never shows in a sent box and the existing purge works unchanged. |
| 2 | **Modal over the current page** (portal on `document.body`, `role="dialog"`), so the page and its panels stay as they were. Escape, « × », « Annuler » or a click outside close it. |
| 3 | Failed API calls are recorded by the API client itself (`on_error` option of `Client` / `Fetcher`): every `nok` answer as `METHOD /path → error_code`, a call that did not complete with its message. The path has no query string. Uncaught errors keep `Name: message`; resource load errors (no message, no error) are ignored. |
| 4 | 5 per hour, then 20 per day, per player, on the in-memory limiter of slices 032/062 (keys `<player_id>:bug-report:hour` / `:day`), real time. Refused → `429 request:rate-limited`. The hourly window is checked first, so an hourly refusal never uses the daily budget. Validation errors do not count. |
| 5 | No notification beyond the open count in the console navigation (refreshed every minute while the console is open). |

## Implementation notes

- **Domain** (`core/bug-report/`): `BugReportEntity` (`close` refuses a closed report with `bug-report:already-closed`; `reopen` refuses an open one with `bug-report:already-open`, a code the spec did not name, and clears outcome, note, `closed_by`, `closed_at`; the letter already sent stays). `BugReportService`: description trimmed then 10–2 000 characters; outcome one of the five (`bug-report:outcome-invalid`); note trimmed, blank = none, over 1 000 → `bug-report:note-too-long`; system-controlled reporter → `bug-report:system-player` (they cannot log in, so it is only a guard). Codes registered in `web/known-error-codes.ts`.
- **Context** (server): known fields coerced and cut (`page` 500, `build_id` 100, `user_agent` 500, `language` 35; `viewport` `{ width, height, pixel_ratio }`; the last 10 `client_errors` with stack lines removed and 300 characters each; `occurred_at`). Query parameters named like a token, password, secret, auth, key or session are dropped from `page`, and so is the hash. Unknown top-level fields are kept (strings cut to 1 000) while they fit. The client part is capped at 16 KB minus 1 KB kept for the server part: over it, the unknown fields go first, then the oldest client errors, then `user_agent` and `page` are cut, and `truncated: true` is set. Never rejected; only the 32 KB JSON body limit of 062 can refuse a request, which the web client cannot reach (it drops the oldest errors to stay under the same cap, so the preview matches what is stored).
- **Server part** (`context.server`): `location` (`{ kind: 'city', id, name, coordinates }` or `{ kind: 'outpost', id, type, coordinates }`) when the page is `/city/<id>…` or `/outpost/<id>…` of one of the reporter's own locations, else `null`; `server_version` = `BUILD_ID` when set, else the `id` of `WEB_DIST_DIR/version.json` written by the web build (same commit in the production image), else `null`.
- **Close** (`app/command/bug-report/close.ts`): one transaction updates the report and inserts the letter; `mail:received` is emitted after the commit (`Factory.afterCommit`). Letter: subject « Votre rapport de bug : <label> », body « Bonjour, », the report date in Paris time (« 29 novembre 2026 »), the first 200 characters of the description in « », « Issue : <label>. <sentence> », « Note de l'équipe : » and the note when given, signed « L'équipe d'Eoneom ». Sentences: `fixed` as in §5; `not_a_bug` « Après vérification, ce comportement est celui prévu par les règles du jeu. »; `duplicate` « Ce problème nous avait déjà été signalé : il est suivi avec le rapport d'origine. »; `cannot_reproduce` « Nous n'avons pas réussi à reproduire le problème. S'il revient, envoyez un nouveau rapport avec le plus de détails possible. »; `wont_fix` « Nous avons décidé de ne pas modifier ce comportement pour le moment. ».
- **API**: `POST /api/bug-report` → `{ id }`. Admin list `GET /api/admin/bug-reports?status=open|closed|all&page=`: default `open`, anything else than `open`/`closed` lists all (open first, then newest); 20 per page; items `id`, `player` (`{ id, name, faction_code }`), `created_at`, `first_line` (first non-blank line, 140 characters), `page`, `build_id`, `status`, `outcome`; plus `total`, `page`, `page_size` and `open_count` (whatever the filter, for the navigation). Detail adds `description`, `context`, `note`, `closed_by` (`{ id, name }`), `closed_at`. Close and reopen answer the updated detail. A malformed id → `bug-report:not-found`.
- **Persistence**: migration `00037_bug_reports`: table `bug_report` as in §6 (`status` checked to `open`/`closed`, default `open`; `context` jsonb default `{}`; `closed_by` references `player` `ON DELETE SET NULL`), index `(status, created_at)`; `mail.sender_id` drops `NOT NULL` (down deletes the game letters first).
- **Web, player side** (`modules/communication/bug-report/`): `BugReportButton` (bug glyph, `aria-label` and tooltip « Signaler un bug ») sits in the HUD before the clock; `BugReportForm` takes the context once when it opens (`occurred_at` = opening time), shows it as JSON under « Voir » and sends that same object; « Envoyer » stays disabled under 10 characters (counter `n / 2000`, `maxLength` 2 000); a server error shows translated in the form (`role="alert"`) and the text stays; success clears the draft, closes and sends the radio « Merci, rapport envoyé. ». The draft is a module-level store (`draft.ts`), kept until sent or the page reloads. `error-buffer.ts` is started in `index.tsx` before the first render; `helpers/api.ts` passes `recordApiFailure` to the client. The build id is `__EONEOM_BUILD_ID__` (defined by the web build, slice 062 « Nouvelle version disponible »), else `VITE_BUILD_ID`, else `dev`. The button is in the game HUD only (the operator console has no HUD).
- **Web, operator side** (`modules/admin/bug-reports/`, `routes/admin/bug-reports.tsx`, behind `AdminRouteGate`): search params `status`, `page`, `report`. Filter buttons Ouverts / Clôturés / Tous; table (player, date, page, first line, build id, state); detail with the description, readable fields (page, game and server versions, location, browser, screen, language, form opening time, truncation), the recent errors, collapsible raw JSON, the player linked to their in-game profile (`/player/<id>`, the console has no per-player view), then the close form (outcome select, optional note, « Clôturer et prévenir le joueur ») or the outcome, note, closer and date with « Rouvrir ». « Rapports de bug » in the console header carries the open count.
- **Courrier**: list and letter show « L'équipe d'Eoneom » for `sender: null`; « Répondre » and « Signaler » hidden for `from_game`. The `communication:report-invalid` copy became « Ce message ne peut pas être signalé » (it now covers game letters too).

## Evidence

Checks run on 2026-11-29.

| Check | Result |
| --- | --- |
| `yarn client:build`, `yarn build` | pass |
| `yarn server:test` | 292 files, 1951 tests pass |
| `yarn web:test` | 128 files, 725 tests pass (1 skipped) |
| `tsc --noEmit` | server 40 errors (baseline 40), web 60 (baseline 60) |

Live check on a copy of the game database (dropped afterwards), server on port 3100 with `ADMIN_PLAYER_NAMES=BugAdmin`, `WEB_DIST_DIR=apps/web/dist`:

| Case | Observed |
| --- | --- |
| Migration | `00037_bug_reports` executed. |
| Validation | `court` → `bug-report:description-too-short`; 2 001 characters → `bug-report:description-too-long`. |
| Report | stored with `page` stripped of `token=leak`, the client error without its stack line, an extra 20 000-character field cut to 1 000, `server.location` = the reporter's city with coordinates, `server_version` read from `version.json`. |
| Rate limit | 5 reports accepted, the 6th → `429 request:rate-limited`. |
| Admin gate | list, detail, close and reopen as a non-admin → `admin:forbidden`. |
| Admin | list `total 5`, `open_count 5`, first line and page as sent; bad outcome → `bug-report:outcome-invalid`; close `fixed` with a note → `closed`, `closed_by` BugAdmin; second close → `bug-report:already-closed`. |
| Letter | exactly one `mail:received` on the player's WebSocket; inbox holds one letter `sender: null`, `from_game: true`, subject « Votre rapport de bug : Corrigé », body as in the implementation notes; reply → `communication:reply-invalid`; report → `communication:report-invalid`; the admin's sent box stays empty. |
| Reopen | → `open`, outcome cleared, no new letter; reopening again → `bug-report:already-open`; filters `closed` 0, `all` 5. |

Not checked in a real browser (no browser driven): the HUD button, the modal over the panels and the admin page were checked by the component tests only.

## First steps ([`066`](../066-first-steps/spec.md))

The bug-report button stays its own HUD icon before the clock, always visible. The new player menu sits after the clock and does not repeat it. The tutorial does not start while the bug-report form is open, and the form cannot open while the tutorial is shown (the shell is `inert`).

## Evidence index

| Area | Paths |
| --- | --- |
| Domain | `apps/server/src/core/bug-report/{constant,error,value,entity,service}.ts` (+ `service.spec.ts`: lengths, outcome, note, stack stripping, page secrets, context coercion, cap and truncation, letter), `core/communication/mail/entity.ts` (`createFromGame`), `core/communication/error.ts` (`REPLY_INVALID`) |
| Commands | `apps/server/src/app/command/bug-report/{create,close,reopen}.ts` (+ `create.spec.ts`: stored context, location ownership, validation before the limit, 5 per hour, 20 per day, system player; `close.spec.ts`: exactly one letter with subject and body and one `mail:received`, `already-closed`, validation, reopen without letter), `app/command/communication/mail/send.ts`, `abuse-report/create.ts` (+ specs) |
| Queries | `apps/server/src/app/query/bug-report/admin.ts`, `app/query/communication/mail/participants.ts` |
| Persistence | `apps/server/src/adapter/database/migrations/00037_bug_reports.ts`, `adapter/database/types.ts`, `adapter/database/repository/bug-report.ts`, `repository/index.ts`, `app/port/repository/{bug-report,generic}.ts`, `adapter/build-id.ts` |
| HTTP | `apps/server/src/web/handler/bug-report/create.ts`, `web/handler/admin/bug-reports/index.ts`, `web/handler/communication/mail/mapper.ts` (+ `list.spec.ts`), `web/router.ts`, `web/known-error-codes.ts`, `web/bug-report-routes.spec.ts` (admin gate on every admin route, list, player route errors) |
| API client | `packages/api-client/src/endpoints/bug-report/`, `endpoints/admin/{bug-reports,index}.ts`, `endpoints/communication/mail/shared.ts`, `endpoints/index.ts`, `fetcher.ts` (`on_error`), `index.ts` |
| Web | `apps/web/src/modules/communication/bug-report/{error-buffer,context,draft,hooks,form,button}.ts(x)` (+ `error-buffer.test.ts`, `form.test.tsx`), `modules/admin/bug-reports/{hooks,page}.ts(x)` (+ `page.test.tsx`), `routes/admin/bug-reports.tsx`, `modules/admin/layout.tsx`, `ui/shell/hud.tsx`, `helpers/api.ts`, `index.tsx`, `helpers/error-translations.ts`, `modules/communication/mail/{list,details,reply}.ts(x)`, `modules/player/links.test.tsx` |
| Docs | `CONTEXT.md` (Letter, Bug report, Outcome), `specs/README.md`, `specs/021-admin-operator-tools/spec.md`, `specs/032-messaging/spec.md` |
