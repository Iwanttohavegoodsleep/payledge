# Design: Payledge

The locked look. Every screen shares it. Change it on purpose, in its own PR. It is a first version and can grow.

The idea: **receipt paper on quiet white cards.** Every payment is a small torn receipt. The day's total is one long receipt.

Open [docs/design/cashier.html](docs/design/cashier.html) and [docs/design/owner.html](docs/design/owner.html) in a browser to see it. They are drawings with made-up data: copy the look, not the code. They are from before the colours for ways to pay. Loading and empty screens are not drawn.

## System

- Genre: modern-minimal
- Shape: app screen (use hallmark's app rules, `--scope app`)
- Theme: custom (vibe: "quiet, white, receipt paper")
- Light mode only

## Colour

`app/globals.css` is the source of truth. Use the Tailwind names, never a raw colour. Buttons, text and panels are black, white or grey. Colour always means something: how a customer paid, a problem, or arrived.

| Name | Value | For |
| --- | --- | --- |
| `background` | `#ffffff` | the page and receipts |
| `canvas` | `#efeff1` | behind the page on wide screens |
| `muted`, `secondary` | `#f5f5f6` | panels, the selected row, quiet buttons |
| `border` | `#ebebed` | thin lines |
| `faint` | `#c9c9ce` | dashed lines, the print on an empty receipt |
| `foreground`, `primary` | `#18181a` | text, the main button |
| `muted-foreground` | `#6b6b72` | labels, times |
| `destructive` | `#b4442c` | a problem: reused, or not readable |
| `success` | `#2f7d57` | arrived |
| `--pay-gcash` | `#1d5fd1` | GCash |
| `--pay-maya` | `#19b39a` | Maya |
| `--pay-bank` | `#eb9a12` | banks |
| `--pay-other` | `#a8327f` | other wallets |

The four `--pay` colours are for marks: a dot, a bar, the print on a tiny receipt. Never for text, and always with the name beside it. `lib/pay-colors.ts` gives them. They were tested as a set for people who are colour blind, so don't change one alone. No grey blocks where data belongs: they look like a page that is still loading.

There is no camera screen: **Take photo** opens the phone's own camera.

## Type

One family: Geist. Money uses `tabular-nums`.

- The one big total on a screen: 42 px (36 on phones), weight 300, tight. Use the `total` class.
- Headings: 18 to 19 px, weight 500. Text: 14 px. Small text: 12.5 px, never smaller except inside a small receipt.
- Fields people type in are at least 16 px, or iPhones zoom in.
- Sentence case. No capital-letter labels, no bold blocks of text.

## Shape and layout

- Receipts have a torn bottom edge: the `torn` class. Put the shadow on a wrapper, because the edge cuts it off.
- Buttons are pills. The quiet button is `secondary` on white and `outline` on a grey panel, where `secondary` would vanish. Panels have 20 px corners (`rounded-xl`), small fields 12 px (`rounded-lg`).
- Space separates things first, then a grey panel, then a thin line. No box inside a box.
- Cashier: the main action sits at the bottom, within thumb reach. Scan is a round camera button. An owner has it beside the total instead, and everyone on a computer has a button with words, so it never covers a decision. Anything tappable is at least 44 px.
- One grid for a day. From 1024 px: the work on the left (what to check, then the receipts), and the numbers on the right, 352 px wide. On an owner's phone the numbers come last. A cashier's total comes before the receipts.
- What to check is a list. The chosen one opens in its own place, with its receipt and its decision. After a decision the next receipt waits for a tap, or a double tap would decide that one too.
- Rows of receipts have a thin line between them. From 1280 px they have columns: the way to pay, who and when, whether it arrived, the amount.
- The search stands beside the heading of the receipts. A long list shows 8 and a button for all of them.
- From 768 px: white cards on `canvas`, at most 1152 px wide, one card for each group: the `card` classes in `components/sheet.tsx`. A page with one group is one card: `Sheet`. The bar at the top, the total, the date and Scan stand on `canvas`, so a quiet button there is white. A phone has no cards, only space.
- The name of the app is 20 px with a small black receipt: the `Brand` component. `app/icon.svg` is the same drawing.
- A small sheet opens under the button it belongs to: `PopoverSheet`, for the calendar and the account. It is white, with a thin line and a shadow. In the calendar a dot means receipts, black is the day on the page, and a ring is today.
- Sales by hour: thin bars, the amount above. The list of ways to pay under it, with the same colours, is the legend. With sales in only one hour, a sentence instead.

## States

Every screen that loads data has four: loading, empty, error and full. An error says what broke and what to do next. A reused receipt shows two copies stacked.

## Motion

Only colour changes on press, hover and selection, 140 ms.

## Words

Say what a store owner would say: "Not ticked yet", not "Unreconciled". A button says what happens: "Save ₱480.00", "Take it again".
