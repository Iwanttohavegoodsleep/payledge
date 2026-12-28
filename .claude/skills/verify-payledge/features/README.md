# Feature guides

One short file per feature, so that anyone can find it in the app and check it. Add or change the guide in the same PR as the feature.

## Guides

- [sign-in.md](sign-in.md): make an account, sign in and out, choose a new password
- [store-setup.md](store-setup.md): an owner names their store
- [staff.md](staff.md): an owner invites a cashier, who joins on their own phone
- [scan.md](scan.md): take or choose a photo of a receipt, check what the AI read, and save it
- [duplicates.md](duplicates.md): the warning when a receipt was already used
- [receipts.md](receipts.md): the day's list and total, search, and ticking or removing a receipt
- [demo.md](demo.md): a visitor tries the app without an account

## How to write one

Describe what a user sees and does, not the code. Name the file after the feature, such as `scan.md`, add it to the list above, and use these headings:

- **What it does**: one or two sentences, and who can use it (owner, cashier or both).
- **Start from**: what must exist first, such as a store or a saved receipt, with a link to the guide that makes it.
- **How to get there**: every way to reach it, as the user does.
- **Steps**: what to click and type, and what must appear after each step. Use exact button names and amounts.
- **Must not happen**: wrong input, a double tap, the other role, another store.
- **Rows**: the query that shows what was stored.
- **Watch out**: anything that confuses a tester. Leave it out if there is nothing.
