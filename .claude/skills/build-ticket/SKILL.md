---
name: build-ticket
description: Build one Payledge ticket from start to finish - take it, code it, write the right tests, prove it works, get a fresh review and open the PR. Use when asked to build, take, pick up or work on a ticket or story, such as "do sc-41" or "take the next ticket".
---

# Build a ticket

One ticket, one branch, one PR. Follow [AGENTS.md](../../../AGENTS.md) all the way through.

## 1. Take it

1. Check with `get_whoami` that the Shortcut workspace is `payledge`. Stop if it is another. If Shortcut is not connected, ask the user for the ticket text and to move the card.
2. Take a ticket from To Do that has no owner and is not blocked: every ticket it needs is merged into `main`. Read all of it, with the tickets it links to.
3. Assign the user, and move it to In Progress.
4. Pull `main`, and make the branch `name/sc-123/short-title`.

## 2. Understand it

1. Read the part of [docs/plan.md](../../../docs/plan.md) it touches. For a screen, read [design.md](../../../design.md) too.
2. Read the guide in `node_modules/next/dist/docs/` for each Next.js feature you will use.
3. Look for code that already does part of it.
4. If the ticket and the plan disagree, or a choice changes what users get, ask. Do not guess.

## 3. Build it

- Do what is under "Build" and nothing under "Not included".
- For a database change, run `npm run db:start`, add a migration with `npx supabase migration new <name>`, then run `npm run db:reset` and `npm run db:types`. The reset empties the local database.
- For a new screen, use the hallmark skill.

## 4. Test it

Write the tests while you build. Pick by what can break:

| What you changed | Test |
| --- | --- |
| A calculation, or reading text | Unit test in `test/unit/`, with the odd values: zero, empty, too long, another time zone |
| A table, access rule or database function | Test on the local database as an owner, a cashier, a removed cashier and someone from another store |
| Something two people can do at once | Test that sends many requests at the same time and counts the results |
| A page or form | Follow it in the browser with the verify-payledge skill. Add a browser test in `e2e/` for what must keep working |
| A bug | A test that fails without the fix. Run it once without the fix to be sure |

"Done when" in the ticket is the minimum. Each line needs a test or a proof.

Run these one after another, because together they can fill the memory of a small computer:

    npm run lint
    npm run typecheck
    npm test
    npm run test:e2e

The last two need the local database: `npm run db:start`. `test:e2e` builds the app and runs the browser tests in `e2e/`. It needs a browser once: `npx playwright install chromium`.

Put tests that use the local database in `test/db/`. The others go in `test/unit/` and also run on Windows and macOS.

## 5. Prove it

- **Users can see or do something new:** use the [verify-payledge](../verify-payledge/SKILL.md) skill, and add or update the feature guide.
- **Database only, with no screen yet:** the tests from step 4 are the proof. The ticket that adds the screen adds the guide.
- **Text or settings only:** follow the text word for word, or use the setting once, and save what happened.

## 6. Get a fresh review

Ask an agent or a person who has not seen the work to break it. Give them the ticket, the branch and what you claim it does. They change nothing, show proof of each bug, and say what they did not check.

Check each finding yourself. Fix the real ones, with a test. Then run step 4 again, and step 5 for what the fix touched.

## 7. Open the PR

1. Read the whole diff. Look for keys, real names, leftover code, and claims in comments that are not true.
2. Go through "Done when" and `AGENTS.md` line by line.
3. Write why, what changed, what was tested with the results, and what was **not** tested. Link the ticket.
4. Move the ticket to In Review. Wait for the checks, and fix what fails.

Do not merge unless the user says so. After the merge, move the ticket to Done, and move each ticket that is now unblocked to To Do.
