# Demo

## What it does

A visitor without an account opens a store with made-up receipts, as its owner. They scan receipts that come with the app. Each visitor gets their own store, and it is deleted after a day.

## Start from

Nothing. Be signed out.

## How to get there

On the sign-in page, press **Try the demo**.

## Steps

1. Press **Try the demo**. "Bea's Store" opens with ₱4,230.50 for today, "saved by Ana and Leo", and one receipt under "Used twice". The day before has ₱3,905.00.
2. Press the round **Scan a receipt** button. There is no camera button, but three made-up receipts.
3. Press **A new payment**. "Same as the photo?" opens with the picture, ₱480.00 and GCash. Press **Save ₱480.00**. "Receipt saved" shows.
4. Press **Scan another**, then **One that was already used**. "Already saved ... by Ana" shows. Press **Save ₱1,250.00**. "Already used" shows.
5. Press **Back to my store**. The total is ₱4,710.50. Both receipts are there: the new one in the list, the other one under "Used twice".
6. Scan **A blurry photo**. It asks for the amount and the reference number, without **Read it again**.
7. Press **Start over** on the home page. The total is ₱4,230.50 again, and what you scanned is gone.
8. Open **Staff**. There are 2 cashiers and no form to invite another.
9. Press **Leave the demo**. The sign-in page opens.

## Must not happen

- The demo asks Gemini, or takes a photo. `POST /api/receipts` and `POST /api/receipts/<id>/extract` answer 403 with `demo`.
- A visitor sends an invite, changes the password of the demo login, or sees another store.
- Two visitors see each other's receipts.
- Someone who is signed in to their own store ends up in the demo.
- A receipt of the demo has a time that is still to come.

## Rows

    npm run verify sql "select s.name, s.created_at, count(p.*) from stores s join payments p on p.store_id = s.id where s.demo group by s.id"

A new demo store has 11 receipts.

## Watch out

- After 100 starts in an hour the button says "Many people are trying the demo now". Many test runs in a row can do that too. `npm run db:reset` helps, and empties the local database.
- A visitor whose demo store was deleted sees "This demo has ended" with **Start over**, for up to an hour. After that they are signed out.
- Old demo stores are deleted when the next visitor presses **Try the demo**, not by a clock.
- Just after midnight in Manila, all of today's receipts are from the last few minutes.
- The pictures are in `public/demo`. After a change in `lib/demo.ts`, run `npx tsx scripts/demo-photos.mts`.
