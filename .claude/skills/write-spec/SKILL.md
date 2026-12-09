---
name: write-spec
description: Write or revise an eoneom feature spec (specs/NNN-name/spec.md) in the house format. It covers decisions, vocabulary, rules, API, UI, persistence, testing, updates to other specs, and the numbers left for the owner to confirm. Use when the owner asks to design, plan or « ajouter dans les specs » a feature or change.
---

# Write a spec

## Before writing

1. **Find the next free slice number** in `specs/` and `specs/README.md`.
2. **Read the specs this feature touches**, and the code that implements them today. Search for every reader of the behaviour you change: the spec must name them.
3. **Gather the facts**, and measure when it matters. If a design choice is genuinely the owner's to make, ask it in one short question round, with your recommendation first. Otherwise decide, and list the choice under « Numbers to confirm on review ».

## Rules

- **English prose.** UI copy is quoted in French: « … ».
- **Never name or compare to other games.** Describe mechanics on their own terms.
- **Never name real players or their cities.** The repository is public, so use generic examples (« Ville (12, 40) »).
- **Use the vocabulary of `CONTEXT.md`.** New terms go in the spec's Vocabulary table.
- **Exact numbers**, with units and game-time vs real-time made explicit. `gameTimeScale` divides durations.
- **Existing data.** Say what happens to rows already in production, and to in-flight movements, jobs and events.

## Template

```markdown
# Slice NNN — <Titre>

**Status**: Planned.

**Index**: <Titre>: <one line on what it does, the « Topic » of its row in `specs/README.md`>

## Summary
Why (the problem, with evidence), then what changes, as a short numbered list.

**Depends on**: linked specs.

## Decisions (proposed, to confirm on review)
| Topic | Decision |

## Vocabulary (to add to `CONTEXT.md` on implementation)
| Term | Meaning | Avoid |

## 1. … (rules, numbered sections; formulas in code spans; tables for effects and hooks, naming the code that reads them)

## HTTP and API client
## Web UI
| Place | Change |
## Constants
| Constant | Value |
## Persistence and migration
(tables and columns, migration number, boot data step, what happens to existing rows)

## Testing
| Area | Cases |

## Out of scope
## Updates to other specs
| Spec | Change |
## Files (expected)
## Numbers to confirm on review
1. …
```

Drop sections that don't apply. Add « AI and system players », « Reports, events and radio » or « Objectives » when they apply.

**« Updates to other specs » rows.** The first cell names the specs, as links: `[006](../006-city-lifecycle-gathering/spec.md)`, several joined by « / » or « , ». A file outside `specs/` is written as code (`` `CONTEXT.md` ``). The « Change » cell is one line; `yarn specs:index` copies it into the specs it names.

## After writing

- **Index.** Run `yarn specs:index`, then `yarn specs:check`. Never edit the generated parts by hand:
  - the README row (table of `specs/README.md`) comes from the spec's number, Index line and Status line;
  - each spec named in « Updates to other specs » gets a line in its generated « Later slices » block, with the slice's status while it is not implemented.
- **Conflicts.** The generated parts sit between `<!-- specs-index:… -->` markers. A merge conflict inside them is resolved by taking either side, then rerunning `yarn specs:index`.
- **Commit.** Commit only the spec files and the files `yarn specs:index` changed, with pathspecs, so other work in progress stays out: `git commit -m "docs(specs): plan NNN <topic> — <one line>" -- <paths>`. Then push. Specs don't trigger a deploy.
- **Summary for the owner,** in French:
  - the mechanics;
  - what players will see;
  - the numbers to confirm.
