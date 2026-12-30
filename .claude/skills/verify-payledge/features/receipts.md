# Receipts

## What it does

The owner sees the day's saved receipts, total, sales by hour, totals by provider/app and cashier, and what is left to check: payments that are not ticked yet, and receipts that were used twice. They can search by reference number across all days, open any receipt to see its photo and labels ("Edited", "Typed by hand"), tick/untick whether the payment arrived, or remove a wrong entry to free its reference number.

A cashier sees their own receipts and the day's total on a paper receipt, without the chart, "Check these" and the tick and remove buttons.

The list loads again by itself every 15 seconds while it is open.

## Start from

An owner and at least one cashier in the same store, with a few saved receipts and one duplicate. See [scan.md](scan.md).

## How to get there

Sign in and open `/`. Use **Day before** / **Next day** to switch days, press the date for a calendar, or the search beside **Receipts** to search by reference number across all days.

## Steps

1. On `/` as the owner, check the big total at the top: it equals the sum of `saved` receipts for that day (duplicates, drafts, and removed entries are not counted).
2. Check **Sales by hour** (a chart once there are sales in two different hours), **How people paid** (GCash, Maya, and each bank/other wallet by name), and **By cashier**, which shows with two or more people.
3. Look at **Check these**: used-twice receipts come first, then at most 5 payments that are not ticked. Choose one, and it opens in its own place with **It arrived** and **Remove**, or with **See the first one**. After **It arrived** it leaves the list, and "That one is done. Choose the next receipt." shows.
4. Type a reference number into **Search reference number** using different spaces or dashes, and press **Search**. Matching receipts appear across all days.
5. Open a receipt from the list (`/scan/<id>`). Confirm its photo, cashier/time, and **Edited** or **Typed by hand** label when applicable.
6. Press **It arrived**. Reload: the green arrived badge and **Untick** button stay. Press **Untick** to clear it.
7. Press **Remove** on a wrong entry. It asks first. **Keep it** changes nothing. Press **Remove** twice, and "This receipt was removed" shows, the day's total drops, and scanning the same reference number again now saves as `saved`.
8. Sign in as a cashier and open `/` and `/scan/<id>`: only their own receipts and total appear, and neither **It arrived** nor **Remove** is shown.
9. On a day with more than 10 receipts, the list shows 8. **Show all** shows the rest.
10. Press the date. The calendar opens on the month of that day, with a dot on each day that has receipts and a ring on today. Go to an earlier month and choose a day: its receipts show and the calendar closes. **Go to today** goes back.

## Must not happen

- The calendar marks a day for a cashier who has no receipts of their own on it, or lets someone choose a later day.
- Duplicates, drafts, or removed entries are counted in the daily total.
- A cashier can tick arrived or remove a receipt, either in the UI or by calling `set_arrived` / `remove_payment` directly.
- A receipt saved near midnight lands on the wrong day for the store's time zone.
- A double tap on **Remove** removes the receipt without an answer to the question.
- The total of a day with more than 1,000 receipts leaves some out.
- Horizontal scrolling on 390 px phones or 1280 px desktop.

## Rows

    npm run verify sql "select id, status, amount_centavos, provider, provider_name, reference_number, arrived_at, removed_at from payments order by captured_at desc"
