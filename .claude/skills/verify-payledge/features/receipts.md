# Receipts

## What it does

The owner sees the day's saved receipts, total, sales by hour, totals by provider/app and cashier, and duplicates shown apart beside their first entry. They can search by reference number across all days, open any receipt to see its photo and labels ("Edited", "Typed by hand"), tick/untick whether the payment arrived, or remove a wrong entry to free its reference number.

A cashier sees the same list with only their own receipts and total, without the tick and remove buttons.

## Start from

An owner and at least one cashier in the same store, with a few saved receipts and one duplicate. See [scan.md](scan.md).

## How to get there

Sign in and open `/`. Use **Day before** / **Next day** to switch days, or the search bar at the top to search by reference number across all days.

## Steps

1. On `/` as the owner, check the big total at the top: it equals the sum of `saved` receipts for that day (duplicates, drafts, and removed entries are not counted).
2. Check **Sales by hour**, **How people paid** (GCash, Maya, and each bank/other wallet by name), and **By cashier**.
3. Check **Used twice**: any duplicate saved that day appears apart, beside its first entry, with links to both.
4. Type a reference number into **Search reference number** using different spaces or dashes, and press **Search**. Matching receipts appear across all days.
5. Open a receipt from the list (`/scan/<id>`). Confirm its photo, cashier/time, and **Edited** or **Typed by hand** label when applicable.
6. Press **It arrived**. Reload: the green arrived badge and **Untick** button stay. Press **Untick** to clear it.
7. Press **Remove** on a wrong entry. It asks first. **Keep it** changes nothing. Press **Remove** twice, and "This receipt was removed" shows, the day's total drops, and scanning the same reference number again now saves as `saved`.
8. Sign in as a cashier and open `/` and `/scan/<id>`: only their own receipts and total appear, and neither **It arrived** nor **Remove** is shown.

## Must not happen

- Duplicates, drafts, or removed entries are counted in the daily total.
- A cashier can tick arrived or remove a receipt, either in the UI or by calling `set_arrived` / `remove_payment` directly.
- A receipt saved near midnight lands on the wrong day for the store's time zone.
- A double tap on **Remove** removes the receipt without an answer to the question.
- The total of a day with more than 1,000 receipts leaves some out.
- Horizontal scrolling on 390 px phones or 1280 px desktop.

## Rows

    npm run verify sql "select id, status, amount_centavos, provider, provider_name, reference_number, arrived_at, removed_at from payments order by captured_at desc"
