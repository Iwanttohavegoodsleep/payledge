# Payledge

In many small stores in the Philippines, the cashier takes a photo when a customer pays with GCash, Maya or a bank app. By closing time those photos are spread over someone's gallery. Nobody has added them up, and nobody would notice if a customer showed the same receipt twice.

Payledge reads the photo, stops a receipt that was already used, and gives the owner the day's total.

**[Open the app](https://payledge-app.vercel.app)**: make an account and a store, then scan a made-up receipt.

![The owner's page: ₱7,555.00 for the day, a GCash receipt that was used twice, the list of receipts, and sales by hour, by app and by cashier](docs/pictures/owner.png)

## At the counter

![Three phone screens: the photo of a receipt, the values to compare with it, and the same receipt scanned again and marked Already used](docs/pictures/scan.png)

1. The cashier takes a photo of the customer's screen.
2. Google's Gemini reads the amount, the reference number and the app. The cashier compares them with the photo, fixes what is wrong and saves.
3. If the store already saved that reference number, the screen says who saved it and when. The second one isn't counted.

A blurry photo doesn't stop the line, because the cashier can type the values. The same goes for a busy day: the AI reads up to 25 photos a day for each store.

## At closing time

![Three phone screens: a cashier's own day as a paper receipt, the owner's day, and the calendar with a dot on each day that has receipts](docs/pictures/phone.png)

The owner opens their own GCash or bank app and ticks each payment they can find there. What's left under "Check these" is what to ask about. Older days are in the calendar, and the search looks for a reference number in every day.

Owners invite their cashiers by email. A cashier sees only the receipts they scanned.

**Payledge can't see anyone's bank account.** "Saved" means that a cashier checked the receipt. Only the owner's tick means that the money arrived.

The stores, names and receipts in these pictures are made up, and the reading in them comes from the stand-in that the tests use.

## How it's built

Next.js and React on Vercel. Supabase for the database, sign-in and photos. Gemini for reading.

- **Two phones, one receipt.** When two cashiers save the same receipt in the same second, a unique index in Postgres lets one through and the other is marked as a duplicate.
- **Stores can't see each other.** Postgres decides which rows a person may read. Browsers can't write to the payments table at all, only call a few database functions that check who is asking.
- **The AI only reads.** It fills in the form. A person saves it, and the first reading is kept, so a changed amount can be seen later.
- **Bad signal.** The phone gives each payment its id before sending, so sending it again doesn't make a second one.
- **Photos go after 7 days.** The amounts and reference numbers stay.

The database, access rules and edge cases are in [docs/plan.md](docs/plan.md).

## Run it

You need Node.js 22.18 or newer and Docker. No accounts or keys.

```sh
git clone https://github.com/Iwanttohavegoodsleep/payledge.git
cd payledge
npm ci
npm run db:start
npm run dev
```

Then open http://localhost:3000. The first `db:start` downloads about 5 GB.

Without a Gemini key you type the values yourself. To see the form filled in, put `GEMINI_STAND_IN=good` in `.env.local`: every photo then gets the same made-up reading.

[CONTRIBUTING.md](CONTRIBUTING.md) has the full setup, the tests and what to do when something fails. [docs/online.md](docs/online.md) is about the live app.

## Not tested yet

- The camera and the emails on a real iPhone and a real Android phone
- How often the AI reads each bank or wallet correctly
- A screen reader
- Many stores using it at once
