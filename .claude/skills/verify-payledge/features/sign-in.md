# Sign in

## What it does

A store owner makes an account, confirms their email, signs in and out, and chooses a new password when they forget it. Cashiers use the same sign-in page after their invitation.

## Start from

Nothing. Use a made-up address that ends in `@example.com`. Mail arrives at http://127.0.0.1:54324.

## How to get there

- Open the app signed out: every page inside it leads to **Sign in**.
- **Create an account** and **Forgot your password?** are links under the sign-in form.
- The account is at the top right of every page inside the app: press the name, or the round letter on an owner's phone. It shows the name, email and store, with **Change password** and **Sign out**.

## Steps

1. On **Sign in**, press **Create an account**. Type an email and a password of at least 8 characters, and press **Create account**. The form goes away, and the page says that a link was sent, unless the address already has an account.
2. Before opening the mail, sign in with the same email and password. It says "Confirm your email first. Open the link we sent you.", with the button **Send the link again**.
3. Open the newest mail, and its link. On **Confirm your email**, type the password and press **Confirm my email**. **Set up your store** appears, with the email at the top.
4. Reload. You are still signed in.
5. Open the account and press **Sign out**. **Sign in** appears. The browser's Back button does not bring the account back.
6. Press **Forgot your password?**, type the email and press **Email me a link**. Open the link in the mail, type a new password and press **Save password**. **Set up your store** appears.
7. Sign out. The old password gives "Wrong email or password. Check both, then try again." The new one works.

## Must not happen

- A link that was used, or is over an hour old, signs someone in. It says "This link has expired or was already used."
- Opening the link without pressing the button uses it up.
- The app tells a stranger whether an email has an account. Making an account with a known address, or asking to reset an unknown one, gives the same page as always.
- Someone signs up with another person's email first, and their password works after the owner confirms. Only the password typed on the page from the mail works.
- A typed email or password is still there after going to another page and back.
- The email shows on screen after the session ended. To end it, change the password on another device, then wait up to an hour or edit the session cookie.

## Rows

    npm run verify sql "select email, email_confirmed_at, last_sign_in_at from auth.users"

## Watch out

- Supabase sends one mail a second to an address. A second try sooner than that shows the normal text, but sends nothing.
- A stranger who signs up with a new address and then signs in sees "Confirm your email first", and for a known address "Wrong email or password". This is a known gap.
- The other devices are signed out when their access token runs out, which takes up to an hour.
- The links in mail work on ports 3000, 3100 and 3200. On another port they open port 3000.
- With `next dev`, wait until the page has loaded before typing. React runs effects twice in development, which empties the form once. The built app does not do this.
