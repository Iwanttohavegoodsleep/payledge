# Store setup

## What it does

An owner who just made an account names their store, once. Owners only: a cashier joins a store with an invitation.

## Start from

An owner who is signed in and has no store. See [sign-in.md](sign-in.md), steps 1 to 3.

## How to get there

It opens by itself after signing in, for as long as there is no store. Every other page inside the app leads to it.

## Steps

1. On **Set up your store**, type a store name and your name, and press **Create store**.
2. The home page opens, with the store's name and a round **Scan a receipt** button.
3. Reload. The store is still there.
4. Open `/setup`. You go back to the home page.

## Must not happen

- A name of only spaces is saved. It says "Type the name of your store." or "Type your name."
- A name over 80 characters is saved. It says "Use at most 80 characters."
- A double tap, or **Create store** in two tabs, makes two stores. The second tab opens the first store.
- What was typed is lost after an error, or when the connection drops.
- A database that is down looks like "no store", or leaves "Loading" for more than about 8 seconds. It says "This page didn't load", and **Try again** works.
- A member who was turned off can make a store. They see **Your access is turned off**.

## Rows

    npm run verify sql "select s.name, m.display_name, m.role, m.active from stores s join store_members m on m.store_id = s.id"

## Watch out

There is no button yet to turn a member off. The browser test does it with the server key.
