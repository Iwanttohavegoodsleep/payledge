# Duplicates

## What it does

Warns a cashier or owner that a receipt was already used in their store, as soon as the AI has read it. If they save it all the same, it is kept apart and not counted.

## Start from

A store with two cashiers, Ana and Leo, each on their own browser. See [staff.md](staff.md). Without a Gemini key, start as in [scan.md](scan.md), so that every photo reads the same.

## How to get there

Scan any receipt twice, from the round **Scan a receipt** button on the home page.

## Steps

1. As Ana, scan a receipt and save it. "Receipt saved" shows.
2. As Leo, scan the same receipt. Above the values it says "Already saved at 2:14 PM by Ana", with the real time.
3. Change one digit of the reference number. The warning goes away. Put it back, with other spaces or dashes. The warning is there again.
4. Press the **Save** button. "Already used" shows, with two receipts on top of each other, the same time and name, and "so this one is not counted".
5. As Ana, scan it again and save. "Already used" shows, now with **See the first one**, which opens the first receipt.

For a receipt from an earlier day, the day is there too: "Already saved on Dec 27 at 2:14 PM by Ana".

## Must not happen

- Leo sees more of Ana's receipt than its time and her name. There is no **See the first one** for him.
- A receipt that was used in another store gives a warning. It is saved as usual.
- The same number from another provider counts as used.
- Two people who save the same receipt in the same second both get "Receipt saved".

## Rows

    npm run verify sql "select status, provider, reference_number, reference_key, duplicate_of, captured_at from payments order by captured_at"

One row is `saved`. The others are `duplicate`, and `duplicate_of` is the id of the saved one.

## Watch out

- The time is when the first photo was taken, not when **Save** was pressed.
- A number typed by hand is checked when it is saved, not while typing.
