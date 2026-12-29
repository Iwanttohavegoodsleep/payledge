# Payledge plan

Shared reference for the tickets in Shortcut. When code and this file disagree, fix one of them in the same PR.

In many small stores the cashier photographs the customer's e-wallet receipt. In a phone's gallery those photos don't add up to a total, and nobody notices one that is used twice. Payledge reads each photo, warns about a reused reference number, and gives the owner a list to search with the day's total.

It is a portfolio project: small, finished, online and easy to try.

**Not included:** statement matching, bank connections, cash, shifts, suspicious-receipt flags, receiving accounts, export, products, offline use, several stores per person.

## Decisions to keep

- `saved` means a person checked the reading and saved it. It does not mean that the money arrived. The app says "Receipt saved", never "Payment received".
- "Arrived" comes only from the owner, who ticks it after looking in their own e-wallet.
- `provider` is the app that made the receipt.
- The AI only reads text. Fixed rules decide the rest.
- Money is whole centavos: ₱70.00 is `7000`.
- A day runs from midnight to midnight in the store's time zone, by the time the photo was taken.

## Which receipts work

**Any e-wallet or bank receipt can be scanned.** The AI reads the picture instead of using a fixed template per app.

| Input | Supported |
| --- | --- |
| Photo of the customer's phone screen | Yes, "Take photo" button |
| Screenshot or saved photo | Yes, "Choose from gallery" button |
| GCash, Maya | Yes, each with its own total |
| Other wallets and banks (GoTyme, ShopeePay, GrabPay, BPI, BDO...) | Yes, saved as `other` or `bank` with the app's name, and totalled by that name |
| Receipt whose amount or reference number can't be read | The cashier types it. The entry is marked "typed by hand" |

Accuracy per app is not measured.

## How a receipt flows

```
PHONE                        NEXT.JS SERVER                  SUPABASE / GEMINI
take photo
shrink to 1600 px JPEG
make payment id  ---------> POST /api/receipts
                            check user, file type,
                            size, daily AI limit
                            save photo ------------------->  private bucket
                            create draft ----------------->  payments (draft)
                            read photo ------------------->  Gemini
                            check answer with Zod
                            save AI values --------------->  payments.ai_result
photo + editable  <-------- fields + "already used" warning
fields
fix digits, Save ---------> confirmPayment action -------->  confirm_payment()
                                                             decides the status
Saved / Already used  <-------------------------------------
```

- **The photo is saved before the AI runs**, so an AI failure never loses it. The cashier can retry or type the values.
- **The phone makes the payment id.** Sending the same photo twice after a bad connection reuses the same row and photo. If the AI had not finished, it reads the saved photo again.
- Upload uses a route handler, because Server Actions limit bodies to 1 MB by default. Shrunk photos are about 300 KB; the server rejects anything above 4 MB.
- People see photos through signed URLs that expire after 5 minutes.
- Photos are deleted after 7 days, and the values stay. `GET /api/cleanup` does it once a day, started by Vercel (`vercel.json`) with `CRON_SECRET`. It also clears old demo stores. A photo can stay up to a day longer, until the next run.
- The AI is asked at most 25 times a day for each store and 100 for the whole app (`AI_READS_PER_DAY`), so strangers can't run up the bill. The count for the app is in `private.ai_days`, by the day in Manila.

| Entry point | Who | Does |
| --- | --- | --- |
| `POST /api/receipts` | any active member | upload and extract |
| `POST /api/receipts/[id]/extract` | who made the draft | retry the AI on the saved photo |
| `confirmPayment`, `discardDraft` | who made the draft | server actions that call database functions |
| `setArrived`, `removePayment` | owner | tick a payment as arrived, remove a wrong entry |
| `createStore` | someone without a store | make a store |
| `inviteCashier` | owner | add a cashier |
| `tryDemo` | anyone who is signed out, or in a demo | make a demo store and sign in to it |
| `scanSample` | a visitor in the demo | scan a made-up receipt |

## Database

```
stores --< store_members >-- auth.users
   |                |
   +------< payments
```

```sql
create type member_role as enum ('owner','cashier');
create type provider    as enum ('gcash','maya','bank','other');
create type pay_status  as enum ('draft','saved','duplicate','removed');

create table stores (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 80 and name ~ '\S'),
  timezone text not null default 'Asia/Manila',
  created_at timestamptz not null default now(),
  ai_day date,                                        -- last day the AI was used, in the store's time zone
  ai_reads integer not null default 0,                -- photos the AI was asked to read on that day
  demo boolean not null default false                 -- made for a visitor, deleted after a day
);

create table store_members (            -- user_id as key: one store per person
  user_id uuid primary key references auth.users on delete restrict,
  store_id uuid not null references stores,
  role member_role not null,
  display_name text not null check (length(trim(display_name)) between 1 and 80 and display_name ~ '\S'),
  active boolean not null default true,
  unique (store_id, user_id)
);

create table payments (
  id uuid primary key,                                -- made by the phone
  store_id uuid not null,
  created_by uuid not null,
  provider provider,
  provider_name text,                                 -- app or bank name, for 'bank' and 'other'
  status pay_status not null default 'draft',
  amount_centavos bigint check (amount_centavos > 0),
  reference_number text,                              -- as shown on the receipt
  reference_key text generated always as
    (nullif(upper(regexp_replace(reference_number,'[^A-Za-z0-9]','','g')),'')) stored,
  paid_at timestamptz,                                -- printed on the receipt
  captured_at timestamptz not null default now(),
  image_path text unique,
  ai_result jsonb,                                    -- original reading, never edited
  ai_model text,
  duplicate_of uuid,                                  -- first entry with this reference
  arrived_at timestamptz,                             -- the owner saw the money
  arrived_by uuid,
  removed_at timestamptz,
  removed_by uuid,
  unique (store_id, id),
  foreign key (store_id, created_by) references store_members (store_id, user_id),
  foreign key (store_id, arrived_by) references store_members (store_id, user_id),
  foreign key (store_id, removed_by) references store_members (store_id, user_id),
  foreign key (store_id, duplicate_of) references payments (store_id, id),
  check (status not in ('saved','duplicate')
         or (provider is not null and amount_centavos is not null and reference_key is not null)),
  check ((arrived_at is null) = (arrived_by is null)),
  check (arrived_at is null or status = 'saved'),
  check ((status = 'removed') = (removed_at is not null)),
  check ((removed_at is null) = (removed_by is null))
);
create unique index one_use_per_reference
  on payments (store_id, provider, reference_key)
  where status = 'saved';
create index on payments (store_id, captured_at desc);
create index on payments (store_id, reference_key);
```

"Edited" and "typed by hand" are not stored. They come from comparing the saved values with `ai_result`.

### Access rules (RLS)

RLS (row-level security) means Postgres itself decides which rows each user can see, even if app code has a bug. It is on for every table. Two helpers in a private schema, `my_store()` and `is_owner()`, read `store_members` and return nothing for inactive members, so an inactive cashier is blocked at once.

| Table | Cashier reads | Owner reads | Direct writes from the browser |
| --- | --- | --- | --- |
| stores, store_members | own store / own row | own store | none |
| payments | their own | whole store | **none** |
| photos in storage | own payments | whole store | none |

```sql
create policy read_payments on payments for select to authenticated using (
  store_id = (select private.my_store())
  and (created_by = (select auth.uid()) or (select private.is_owner()))
);
```

A cashier can call Supabase directly from the browser, so status changes go only through database functions that check the caller. Each sets an empty `search_path`, and execute rights are removed from everyone else:

- Signed-in users: `create_store`, `am_i_turned_off`, `list_cashiers` (owners only), `first_use`, `confirm_payment`, `discard_draft`, `set_arrived`, `remove_payment`
- Server only (secret key): `start_receipt`, `save_extraction`, `ai_limit_reached`, `old_photos`, `forget_deleted_photos`, and for the demo `start_demo`, `scan_demo_receipt`, `clear_old_demos`. A cashier can't forge an AI reading. The secret key can read `payments` but not write to it, so app code can't skip the functions.
- `inviteCashier` also uses the secret key, because creating a login needs it. It checks first that the caller is an active owner, and takes the store from the owner's own row.

The secret key lives in one file, `lib/supabase/admin.ts`, marked `server-only`. Roles come from `store_members`, never from user metadata, which users can edit.

### How `confirm_payment` decides

```
lock the row; did the caller make it?
  not a draft any more                     --> change nothing, give its status
  try to save                              --> saved
  the unique index refuses, because this
  store + provider has the reference saved --> duplicate, link to the first one
```

`first_use` takes a payment the caller may read, and gives the time and the name of the first entry, so the check screen can warn before anything is saved. The time is when its photo was taken.

`discard_draft` puts away a draft of the caller: it becomes `removed`. Any other payment keeps its status.

Known limit: two different banks, or two "other" wallets, that show the same reference count as a duplicate. The app name isn't part of the check, because the AI may write one bank's name in two ways, and a reused receipt would then pass.

## Edge cases

| Case | Handling |
| --- | --- |
| Blurry, glare | AI returns `null` for what it can't read and a reason. The screen asks for a retake; typing by hand is allowed and marked. |
| Not a receipt | `is_receipt: false`, so nothing is prefilled |
| Bad AI JSON, timeout, limit reached | One automatic retry for bad JSON, which counts as another reading, 20 s timeout, then "Read it again" or manual entry. Clear message each time. |
| Store reaches 25 AI readings in a day, or all stores together 100 | The photo and draft are still saved, and the cashier types the values. Every try counts. |
| Text in the photo that instructs the AI | Output is only typed fields, and a person confirms them |
| Two phones, same receipt, same second | The unique index lets one through; the other becomes `duplicate` |
| Double tap, bad connection | Same payment id, so one row |
| First entry was wrong | The owner removes it, which frees the reference. Then the right receipt is scanned again. |
| Same reference read under the wrong provider | Not caught. The cashier checks the provider on the screen. |
| Photo left without saving | It stays under "Not saved yet" on the home page of who took it, until they save or discard it. "Take it again" discards it too. |
| Discarded draft, removed entry | Becomes `removed`, and keeps who did it, and its photo until that is 7 days old |
| Photo older than 7 days | Deleted. The values stay, and a draft can still be saved or discarded. |
| Receipt time has no time zone | Read as the store's time zone |
| Cashier's session expired | Sign in again; saved drafts are still there |

## Demo

"Try the demo" opens a store with made-up receipts, without an account. Visitors scan made-up receipts with stored answers. They can't upload a photo, so nobody's real receipt ends up there and a visit costs nothing.

Each visitor gets a demo store of their own (`stores.demo`), with three logins that nobody knows the password of, and that a visitor can't change. So one visitor can't spoil it for another, also at the same moment. "Start over" makes a new one. The next start, or the daily cleanup, deletes demo stores and logins that are older than a day. More than 100 starts in an hour are refused, and a demo store holds at most 200 receipts.

The receipts and their stored answers are in `lib/demo.ts`. Their pictures come with the app, so nothing is saved in storage: `image_path` is `demo/<payment id>/<picture>.jpg`.

## Services

- **AI:** Google Gemini, called only from `lib/extract.ts`. Local work, tests and the demo use stored answers. Google may use free-tier content to improve its products, so no real receipts until paid billing is on.
- **Sign-in:** links in mail open `/auth/confirm`, which needs a button press, because mail apps open links to scan them. That page also sets the password: anyone can sign up with another person's address, and only the person who got the mail may choose the password that works. Changing it later needs a link from the mail or the current password, because staff share phones. An invite link works for an hour, like the others. After that, the mail for a forgotten password lets the cashier in.
- **Email:** Mailpit catches all mail locally. Online, sign-up and invites need an SMTP account, because Supabase's own sender only reaches project members.
- **Hosting:** Vercel and hosted Supabase. The free plans are enough for a demo.
