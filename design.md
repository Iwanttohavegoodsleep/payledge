# Design: Payledge

The locked look. Every screen shares it. Change it on purpose, in its own PR. It is a first version and can grow.

The idea: **receipt paper on a quiet white page.** Every payment is a small torn receipt. Closing a shift prints one long receipt.

Open [docs/design/cashier.html](docs/design/cashier.html) and [docs/design/owner.html](docs/design/owner.html) in a browser to see it. They are drawings with made-up data: copy the look, not the code. Loading and empty screens are not drawn yet.

## System

- Genre: modern-minimal
- Shape: app screen (use hallmark's app rules, `--scope app`)
- Theme: custom (vibe: "quiet, white, receipt paper")
- Light mode only

## Colour

`app/globals.css` is the source of truth. Use the Tailwind names, never a raw colour. Everything is black, white or grey, except two colours that always mean something.

| Name | Value | For |
| --- | --- | --- |
| `background` | `#ffffff` | the page and receipts |
| `canvas` | `#efeff1` | behind the page on wide screens |
| `muted`, `secondary` | `#f5f5f6` | panels, the selected row, quiet buttons |
| `border` | `#ebebed` | thin lines |
| `faint` | `#c9c9ce` | dashed lines, the print on tiny receipts |
| `bar` | `#dfdfe3` | bars in sales by hour |
| `foreground`, `primary` | `#18181a` | text, the main button |
| `muted-foreground` | `#6b6b72` | labels, times |
| `destructive` | `#b4442c` | a problem: not arrived, reused, needs review |
| `success` | `#2f7d57` | arrived, or on shift |

The camera screen is the only dark one: `camera` (`#111113`), with white icons and `camera-foreground` (`#b9b9c0`) for the hint.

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
- Cashier: the main action sits at the bottom, within thumb reach. Scan is a round camera button. Anything tappable is at least 44 px.
- Owner: the day's total, sales by hour, then the problems, each beside its receipt and its decision.

## States

Every screen that loads data has four: loading, empty, error and full. An error says what broke and what to do next. A reused receipt shows two copies stacked.

## Motion

Only colour changes on press, hover and selection, 140 ms.

## Words

Say what a store owner would say: "Hasn't arrived", not "Unreconciled". A button says what happens: "Save ₱480.00", "Take it again".
