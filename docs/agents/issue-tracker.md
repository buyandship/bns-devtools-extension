# Issue tracker: Local Markdown

Issues and specs for this repo live as markdown files in `.scratch/`, which is gitignored: they stay local and are never committed. `.scratch/` is its own nested git repo (history for these notes, separate from the team repo; `git init .scratch` if it doesn't exist yet): commit inside it, never `git add -f` it into the outer repo.

Git worktrees don't contain `.scratch/`. When handing a ticket or spec to an agent working in a worktree (e.g. `/implement-spec` implementers), pass absolute paths into the main checkout, not `.scratch/...` relative ones.

## Conventions

- One feature per directory: `.scratch/<feature-slug>/`
- The spec is `.scratch/<feature-slug>/spec.md`
- Implementation issues are one file per ticket at `.scratch/<feature-slug>/issues/<NN>-<slug>.md`, numbered from `01`, never a single combined tickets file
- Triage state is recorded as a `Status:` line near the top of each issue file (see `triage-labels.md` for the role strings). Fields may be plain (`Status: x`) or bold (`**Status:** x`, as `/to-tickets` writes them); treat both the same
- A ticket is **closed** when its status is `done`, `wontfix`, or `resolved`; any other status (or none) is open
- Comments and conversation history append to the bottom of the file under a `## Comments` heading

## When a skill says "publish to the issue tracker"

Create a new file under `.scratch/<feature-slug>/` (creating the directory if needed).

## When a skill says "fetch the relevant ticket"

Read the file at the referenced path. The user will normally pass the path or the issue number directly.

## When a skill says "close" or "resolve" a ticket

Set `Status: done` for completed work, or `Status: wontfix` for work cancelled or ruled out of scope, then append a short note under a `## Resolution` heading (what landed, or why not). A blocked ticket becomes startable once every ticket in its "Blocked by" is closed.

## Wayfinding operations

Used by `/wayfinder`. The **map** is a file with one **child** file per ticket.

- **Map**: `.scratch/<effort>/map.md` (the Notes / Decisions-so-far / Fog body).
- **Child ticket**: `.scratch/<effort>/issues/NN-<slug>.md`, numbered from `01`, with the question in the body. A `Type:` line records the ticket type (`research`/`prototype`/`grilling`/`task`); a `Status:` line records `claimed`/`resolved`.
- **Blocking**: a `Blocked by: NN, NN` line near the top. A ticket is unblocked when every file it lists is closed.
- **Frontier**: scan `.scratch/<effort>/issues/` for files that are open, unblocked, and unclaimed; first by number wins.
- **Claim**: set `Status: claimed` and save before any work.
- **Resolve**: append the answer under an `## Answer` heading, set `Status: resolved`, then append a context pointer (gist + link) to the map's Decisions-so-far in `map.md`.
- **Close out of scope**: set `Status: wontfix` and add one line to the map's Out of scope section, not Decisions-so-far.
