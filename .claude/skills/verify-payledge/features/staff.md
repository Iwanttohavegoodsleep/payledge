# Staff

## What it does

An owner adds a cashier by email. The cashier chooses a password and signs in on their own phone. Only owners see **Staff**.

## Start from

An owner with a store. See [store-setup.md](store-setup.md). Use another browser, or a private window, as the cashier's phone. Mail arrives at http://127.0.0.1:54324.

## How to get there

**Staff** is next to **Receipts** at the top of the owner's pages.

## Steps

1. Open **Staff**. It says "No cashiers yet".
2. Type a name and an `@example.com` address, and press **Send invite**. It says "We sent an invite to ...", the form is empty again, and the cashier is in the list with "Not joined yet".
3. On the cashier's phone, open the link in the mail. On **Join your store**, type a password and press **Join**. The cashier's home page opens, with their name, the store's name and a round **Scan a receipt** button.
4. Sign the cashier out, and in again with the email and the new password.
5. Reload **Staff**. "Not joined yet" is gone.

## Must not happen

- A cashier sees **Staff**. Opening `/staff` leads them to their home page.
- An email that already has an account is added, also in another store. It says "That email already has a Payledge account. Use another one."
- A link that was used, is over an hour old or is wrong signs someone in. It says "This link has expired or was already used."
- Someone whose link ran out is stuck. **Get a new link** sends one, and it brings them to the same store.
- A failed invite leaves a login behind. The same email can be invited again.
- An owner sees cashiers of another store.
- After the session ends, the browser's Back button shows the staff list. To end it, delete the cookies, then press **Receipts**.

## Rows

    npm run verify sql "select m.display_name, m.role, u.email, u.email_confirmed_at from store_members m join auth.users u on u.id = m.user_id"

## Watch out

- Supabase sends one mail a second to an address, so wait a second before **Get a new link**.
- Signing up with an invited address cancels the invite link. The newer mail, or **Get a new link**, still leads to the same store.
- After changing a mail template, run `npm run db:stop` and `npm run db:start`.
- If the server stops halfway through an invite, a login without a store can be left. That person can use **Get a new link**, but gets **Set up your store**.
