---
name: integrate-worktree
description: Bring the uncommitted work of a worktree-isolated agent (usually one slice implemented in parallel with others) onto the main eoneom checkout, auto-resolving the usual doc conflicts and flagging code conflicts and migration-number clashes. Use when orchestrating parallel slices, before verifying and shipping them. It never commits.
---

# Integrate a worktree

Parallel slices are implemented by agents in their own git worktrees (`.claude/worktrees/agent-…`). Their work stays uncommitted there; this skill brings it onto the main checkout, one worktree at a time.

## 1. Run the script

From the main checkout:

```bash
scripts/integrate-worktree.sh .claude/worktrees/agent-<id>
```

It:
1. exports the worktree's changes against its own HEAD (tracked and untracked, ignored files left out) as a binary patch in a temp folder, through a temporary index (the worktree is not touched);
2. applies it with `git apply --3way` (diff3 markers);
3. auto-resolves doc conflicts:
   - `specs/**/*.md` and `CONTEXT.md` hunks where both sides only appended text (two slices adding a section at the end of the same spec): ours, a blank line, theirs;
   - generated parts (`<!-- specs-index:… -->` blocks, `specs/README.md`): either side, then `node scripts/specs-index.mjs` regenerates them;
4. reports migration-number problems: a new migration numbered at or below the highest already on the checkout, or two files sharing a number;
5. clears the index (`git reset -q`: everything stays in the working tree, new files become untracked) and lists the files that still hold conflict markers.

Exit code: `0` clean, `1` conflict markers remain, `3` only migration-number problems, `2` usage or apply error. Several worktrees can be integrated one after the other without committing in between: the checkout's uncommitted edits count as « ours ». Two slices creating the same new file make `git apply` stop (exit 2): bring that file over by hand.

Code files are never auto-resolved.

## 2. What is left

- **Code conflicts** (exit 1), and follow-ups that need the code of both slices together (for example: wire the report types of a new slice into the 075 report model, register a new job or data step next to another slice's), go to a **non-isolated** subagent working on the main checkout: give it the list of files with markers and what each slice meant.
  - A worktree-isolated agent cannot write outside its worktree. If you send the work to one anyway, ask it to return a patch file (`git diff --binary`) that you apply here.
- **Migration numbers** (exit 3, or printed alongside): when slices ship in a different order than they were numbered, rename the later file to the next free number (`00048_…` after `00047_…`), and every reference to its name (tests, data steps, spec « Persistence and migration » sections). Kysely refuses a migration whose name sorts before one already applied in production, so the order on `main` must be the order of deploys. Run `yarn db:roundtrip` again on the renamed file.
- **Specs index**: if the script warned that `node scripts/specs-index.mjs` failed, fix what it names (often a leftover marker), then run `yarn specs:index` and `yarn specs:check`.

## 3. Then

- Review `git status` and `git diff` like any agent's work.
- `yarn verify` on the main checkout, then the `ship-slice` skill.
- Running `yarn verify` or `yarn knip` *inside* a worktree under `.claude/`: knip falsely reports `apps/server/src/adapter/database/migrate-cli.ts` as unused (not on the main checkout). `yarn verify` tolerates exactly that finding there; a bare `yarn knip` does not.
