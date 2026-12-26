# Payledge

[docs/plan.md](docs/plan.md) has the database, access rules, receipt flow and edge cases. Read the part your ticket touches.

To build a ticket, follow the build-ticket skill (`.claude/skills/build-ticket/SKILL.md`). To check a change in the running app, use the verify-payledge skill (`.claude/skills/verify-payledge/SKILL.md`).

## Data and security

- Payment status changes only inside database functions. Never insert or update `payments`, `shifts`, `payment_events` or statement tables from app code.
- Every new table gets RLS and a test that another store can't read or change its rows.
- The Supabase secret key is used only in `lib/supabase/admin.ts`, which imports `server-only`.
- Roles come from `store_members`, never from user metadata, which users can edit.
- On the server, check the user with `supabase.auth.getClaims()`, never `getSession()`.
- Money is an integer in centavos: ₱70.00 is `7000`.
- Never edit a migration that is on `main`. Add a new one that the running version of the app can live with.
- No real receipts, names, account numbers or keys in the repo, tests or tickets. Real receipts must not go to Gemini's free tier.

## App

- `cacheComponents` is on: visited pages stay mounted in the background. Clear forms after saving, and use a full page load on sign-out, because cashiers share phones.
- The repo must work on Linux, macOS and Windows. Write scripts in Node, not bash. No absolute paths and no global installs.

## Screens

- Read `design.md` before building or changing a screen. It is the locked look and overrides any theme.
- Use the hallmark skill (`.claude/skills/hallmark/SKILL.md`) for every new screen, as an app screen. Skip its theme deal and its `.hallmark` log.
- Before the PR, run `node .claude/skills/hallmark/scripts/sloplint.mjs <files> --genre modern-minimal --scope app` and fix each FAIL that applies. It can't read Tailwind classes fully, so also look at the screen at 390 and 1280 px wide.

## Working together

- Tickets are in the Shortcut workspace `payledge`. Before changing one, check with `get_whoami` that the workspace is `payledge`; stop if it is another.
- Take only unblocked tickets from To Do. Assign yourself and move it to In Progress before starting.
- One ticket per branch and PR. Name the branch `name/sc-123/short-title`, with the Shortcut number and not the number in the title.
- After a merge, move each ticket it unblocked from Backlog to To Do. A ticket is unblocked when all its blockers are merged into `main`.
- Each fixed bug gets a test that fails without the fix.
- In the PR, say what was tested and what was not.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
