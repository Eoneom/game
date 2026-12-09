---
name: implement-slice
description: Implement an eoneom spec slice (specs/NNN-*/spec.md) end to end. Covers the code, a migration if needed, tests, docs, and verification. Use when asked to implement a spec, a slice or one push of a spec. It never commits or pushes; shipping is the ship-slice skill.
---

# Implement a slice

The argument names the slice, for example `070` or `072 push 3`.

## 1. Read before coding

1. Read `specs/<NNN>-*/spec.md` **in full**. It is the source of truth.
   - Sections titled « Decisions (locked) » and « Numbers confirmed on review » are owner-approved: don't change them.
   - When the spec still says « proposed » or « to confirm », ask before implementing, unless the request says the owner accepted it as written. In that case, rename those headings to « Decisions (locked) » and « Numbers confirmed on review ».
2. Read `CLAUDE.md` and `CONTEXT.md`, plus every spec this slice depends on or updates (its « Depends on » and « Updates to other specs »).
3. Find the closest existing feature and copy its patterns: repositories, ports, commands, jobs, handlers, api-client endpoints, web modules and tests. `git log --oneline -- <path>` and `git show --stat <sha>` show how recent slices were built.

## 2. Build

- **Whole scope.** Implement everything the spec asks, or exactly the push you were given. When a point is genuinely ambiguous, pick the option closest to the spec's decisions and write it down as a deviation. Don't stop.
- **Server:**
  - Rules go in `core/`: pure, unit-tested, no I/O.
  - Orchestration goes in `app/` commands and queries.
  - Infrastructure goes in `adapter/`.
  - Core files shared with the web use relative imports.
- **Web:**
  - Reuse the shared components and formats listed in `CLAUDE.md`.
  - New screens are `*.lazy.tsx` routes.
  - UI text is French.
- **Migration**, when needed: the next free number. Follow `CLAUDE.md` § « Database migrations ».
  - Test it with `yarn db:roundtrip`: up, down, up on a throwaway `postgres:16`, seeded with synthetic data larger than the live alpha at the level before it, each step timed. It fails on any error and warns when down does not restore the schema or the row counts; report its timings.
  - When the migration backfills a new building or technology code for every city or player, add the code to `seed_code_since` in `scripts/lib/roundtrip-seed.sql`.
- **Tests:** cover every case of the spec's « Testing » table, following existing patterns. Behaviour changes need a test that fails without the change.
- **Content rules:** no names of other games, no real player names (the repository is public).

## 3. Docs

- **Spec status:** « Implemented on `main` (slice NNN) », or « Pushes 1–k implemented … » for a partial push.
- **« Implementation notes » section:**
  - what was built;
  - deviations, each with its reason;
  - migration and boot-step details;
  - numbers measured.
- **`CONTEXT.md`:** add the new vocabulary.
- **`yarn specs:index`**, then `yarn specs:check`. It rewrites the slice's row in `specs/README.md` from its Status and Index lines, and the generated « Later slices » block of every spec named in its « Updates to other specs » table. Don't edit the README row or append sections to other specs by hand.

## 4. Verify

- **While coding:** `yarn verify:changed` runs the tests related to the changed files, the typecheck, ESLint on the changed files and the content guard (~10–25 s).
- **At the end:** `yarn verify` must pass: install, API client build, builds with the web bundle budget, server and web tests with their coverage thresholds, typecheck, lint, knip, the content guard and `specs:check` (~75 s). It prints one line per step, the test counts, coverage, the landing-page size and the failing tests or first errors, with the log paths.
- In a worktree under `.claude/`, knip falsely reports `apps/server/src/adapter/database/migrate-cli.ts` as unused; `yarn verify` tolerates exactly that finding there.

## 5. Don't

- Don't commit, stash, branch, reset or push. Shipping is done separately with the `ship-slice` skill.
- Don't run the dev server or the game.
- Don't touch `apps/server/.env` or `.claude/` (except skills when asked).
- Don't query or modify production.

## 6. Report

End with a report:
- what was built, by area;
- migration and boot steps, with timings;
- test counts and check results;
- deviations;
- files touched;
- **deploy risks**: what the migration and the boot steps do to live data, what happens to in-flight state (movements, jobs, events), and how the AI's behaviour changes.
