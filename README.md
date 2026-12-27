# Payledge

Payledge helps small stores in the Philippines check e-wallet and bank payments. A cashier photographs the customer's receipt, Payledge reads it and blocks a receipt that was already used, and the owner gets a list to search with the day's total.

It is being built. [docs/plan.md](docs/plan.md) says what it will do and how.

## What you need

- [Git](https://git-scm.com/downloads)
- [Node.js](https://nodejs.org/en/download) 22.18 or newer
- Docker, and it must be running:
  - **Windows and macOS:** [Docker Desktop](https://docs.docker.com/desktop/)
  - **Linux:** [Docker Engine](https://docs.docker.com/engine/install/). Then [let your user run it](https://docs.docker.com/engine/install/linux-postinstall/#manage-docker-as-a-non-root-user) and restart the computer.
- About 7 GB of free disk space, and about 1.5 GB of free memory while the app runs

You need no accounts and no keys to run it.

Check them. Each command must print an answer, not an error:

    git --version
    node --version
    docker info

## Start

The commands are the same on Linux, macOS and Windows.

    git clone https://github.com/Iwanttohavegoodsleep/payledge.git
    cd payledge
    npm ci
    npm run db:start
    npm run dev

Open http://localhost:3000.

- The first `db:start` downloads Supabase, which takes about 5 GB of the disk, so it can take a while. Later starts took up to a minute and a half on our test computer.
- `db:start` runs Supabase on your computer: the database, sign-in and photo storage. It also writes the local keys to `.env.development.local`, which Git ignores.
- Emails that the app sends locally arrive at http://127.0.0.1:54324, and never reach a real person.

## Check your work

The database must be running (`npm run db:start`), and `npm run dev` may stay on.

    npm run lint
    npm run typecheck
    npm test
    npx playwright install chromium
    npm run test:e2e

- `playwright install` is needed once. On Linux, if the browser misses libraries, run `npx playwright install-deps chromium`.
- Run them one after another. Together they can fill the memory of a small computer.

GitHub runs the same checks on every PR.

## Stop

Press Ctrl+C where `npm run dev` runs, then:

    npm run db:stop

**On public Wi-Fi, stop the database.** Others on the same network can reach it while it runs.

## Take a ticket

1. Tickets are in [Shortcut](https://app.shortcut.com/payledge). Ask the owner for an invite.
2. Pick one from **To Do** without an owner. Tickets in Backlog still wait for another ticket.
3. Assign yourself, and move it to In Progress.
4. Make a branch from the newest `main`, with your name and the ticket's Shortcut number:

        git switch main
        git pull
        git switch -c ana/sc-123/short-title

5. Build only what the ticket says, and check it.
6. Open a PR, and move the ticket to In Review. The repo owner approves it.
7. After the merge, move it to Done, and move the tickets that waited only for it to To Do.

Nobody can push to `main` directly.

## Work with an AI agent

Say "do sc-123". The agent reads [AGENTS.md](AGENTS.md), and follows the steps in the `build-ticket` skill.

- **Claude Code** reads the rules, the skills and the connections in `.mcp.json`. For Shortcut, run `/mcp`, choose `shortcut-payledge` and sign in to the `payledge` workspace.
- **Gemini in Antigravity** reads the rules and the skills. It does not read `.mcp.json`, so paste the ticket's text and move the ticket yourself.

Never put real receipts, names, account numbers or keys in the repo, a ticket or a free AI plan.

## What is where

| Place | What |
| --- | --- |
| `app/` | Pages |
| `components/` | Buttons, inputs and other parts of pages |
| `lib/supabase/` | Connections to Supabase |
| `proxy.ts` | Keeps people signed in |
| `supabase/` | Local Supabase settings, and later the database changes |
| `scripts/` | What the `npm run db:` commands use |
| `test/unit/` | Tests that need no database |
| `test/db/` | Tests on the local database |
| `e2e/` | Browser tests |
| `docs/plan.md` | Database, access rules, receipt flow and edge cases |
| `design.md` | How screens must look |
| `AGENTS.md` | Rules for people and AI agents |
| `.claude/skills/` | Step by step guides for AI agents, also useful for people |

## When something goes wrong

| You see | Do this |
| --- | --- |
| `failed to connect to the docker API` | Start Docker. On Linux, check that your user may run it. |
| `Supabase is not fully running` | `npm run db:stop`, then `npm run db:start` |
| `.env.development.local: not found` | `npm run db:start` |
| `running scripts is disabled on this system` (Windows) | PowerShell blocks `npm`. Use Command Prompt, or type `npm.cmd` and `npx.cmd` instead. |
| `Port 3000 is in use` | Next.js picks another port and prints it. Open that one. |
| `failed to bind host port`, `address already in use` | Another program uses port 54321, 54322 or 54324. Stop it, and try again. |

## Tested on

| System | State |
| --- | --- |
| Linux | These steps were followed in an empty folder on Ubuntu |
| macOS | GitHub runs install, types and unit tests. **Nobody has run the app yet** |
| Windows | GitHub runs install, types and unit tests. **Nobody has run the app yet** |

If you are the first on macOS or Windows, follow this page word for word, and open a PR that fixes what did not work and updates this table.
