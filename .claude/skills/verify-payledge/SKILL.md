---
name: verify-payledge
description: Start a clean Payledge, use it in a real browser and collect proof that a change works. Use after changing pages, components, actions, routes or sign-in, or a database function or access rule that a page uses, or when asked to run, check, screenshot or verify Payledge.
---

# Verify Payledge

Run every command from the repository root, on Linux, macOS or Windows. Docker must be running.

    npm run verify start
    npm run verify doctor
    npm run verify sql "<query>"
    npm run verify clean

## Start

If `node_modules` is missing, run `npm ci` first.

**`start` empties the local database**, so ask the user first if they keep test data in it. It starts Supabase if needed, applies every migration, and runs `next dev` on port 3200. It refuses a database or a Docker that is not on this computer. It prints the app address, the address of the test mailbox, and the evidence folder.

- Next.js allows one `next dev` per folder. If one runs here already, `start` refuses. Ask the user, and never stop it yourself.
- One Supabase runs per computer, so only one run at a time, also across worktrees.

## Doctor

Run `doctor` first when something looks wrong. It changes nothing, and names the part that failed: server, home page, database, login, photo storage or mailbox.

## Drive

Use the Playwright MCP from `.mcp.json`, or your agent's own browser. If there is no browser tool, say so and stop. Reading the code is not a check.

1. Open [features/README.md](features/README.md) and follow the guide for what you changed. If there is none, write it.
2. Go through the pages, forms and buttons as the user does. Do not call actions directly, and do not write rows with SQL.
3. Look at 390 px wide first, because cashiers use phones, then at 1280 px.
4. Try what goes wrong: wrong input, a double tap, going back, an expired session, another store's data.

## Proof

Save these in the evidence folder. Git ignores it.

- A picture before the change to the data, and one after.
- The same data after a new page load.
- The stored rows: `npm run verify sql "select ..."`. Queries are read-only. Money is in centavos, so ₱70.00 is `7000`.
- No errors in the browser console or in `server.log`.

Use made-up names and receipts only. If you could not do a step, say what you tried and what was missing. Do not count it as checked.

## Clean

Run `clean` at the end, also after a failed try. It stops the server, and stops Supabase only if `start` started it. The evidence stays.
