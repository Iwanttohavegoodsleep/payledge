# Payledge plan

Shared reference for the tickets in Shortcut. When code and this file disagree, fix one of them in the same PR.

Small stores take GCash, Maya and bank payments into the owner's personal account. Cashiers photograph the customer's receipt as proof. Payledge reads each photo, blocks reused reference numbers, and compares the day's log with the owner's statement.

**Not in the MVP:** products, inventory, barcodes, discounts, live bank connections, offline use, several stores per person.

## Decisions to keep

- `accepted` means the entry passed our checks. It does not mean the money arrived: only the owner's statement shows that.
- `provider` is the app that made the receipt. `store_account_id` is the account that received the money. They can differ.
- Fixed rules decide what needs review. The AI only reads text.
- Money is whole centavos: ₱70.00 is `7000`.

## Which receipts work

**Any e-wallet or bank receipt can be scanned.** The AI reads the picture instead of using a fixed template per app.

| Input | Supported |
| --- | --- |
| Photo of the customer's phone screen | Yes, "Take photo" button |
| Screenshot or saved photo | Yes, "Choose from gallery" button |
| GCash, Maya | Yes, each with its own total |
| Other wallets and banks (GoTyme, ShopeePay, GrabPay, BPI, BDO...) | Yes, saved as `other` or `bank` with the app's name, and totalled by that name |
| Receipt with no reference number, or an unreadable one | Saved, but goes to owner review |

Accuracy per app is unknown until ticket 19 tests it. The test set covers GCash, Maya, at least two other wallets and two banks, as both screenshots and photos of a screen.

## How a receipt flows

```
CASHIER PHONE                NEXT.JS SERVER                  SUPABASE / GEMINI
take photo
shrink to 1600 px JPEG
make payment id  ---------> POST /api/receipts
                            check user, open shift,
                            file type, size, AI limit
                            save photo ------------------->  private bucket
                            create draft ----------------->  payments (draft)
                            read photo ------------------->  Gemini
                            check answer with Zod
                            save AI values --------------->  payments.ai_result
photo + editable  <-------- fields + early warnings
fields
fix digits, Confirm ------> confirmPayment action -------->  confirm_payment()
                                                             decides the status
Accepted / Review / Duplicate  <----------------------------
```

- **The photo is saved before the AI runs**, so an AI failure never loses it. The cashier can retry or type the values.
- **The phone makes the payment id.** Sending the same photo twice after a bad connection reuses the same row.
- Upload uses a route handler, because Server Actions limit bodies to 1 MB by default. Shrunk photos are about 300 KB; the server rejects anything above 4 MB.
- Owners and cashiers see photos through signed URLs that expire after 5 minutes.

| Entry point | Who | Does |
| --- | --- | --- |
| `POST /api/receipts` | cashier | upload and extract |
| `POST /api/receipts/[id]/extract` | cashier | retry the AI |
| `confirmPayment`, `discardDraft`, `addCash`, `openShift` | cashier | server actions that call database functions |
| `closeShift`, `confirmPayment`, `discardDraft` | owner too | close a shift left open and finish its drafts |
| `reviewPayment` | owner | accept or reject, with a note. To accept a receipt without a reference, the owner types one first |
| `inviteCashier`, `setMemberActive`, `saveAccount` | owner | staff and account settings |
| `importStatement`, `linkStatementLine` | owner | reconcile |
| `GET /api/export` | owner | CSV |

## Database

```
stores --< store_members >-- auth.users
   |--< store_accounts --< statement_imports --< statement_lines
   |--< shifts --< payments --< payment_events         |
                      ^--------- matched payment ------+
```

```sql
create type member_role as enum ('owner','cashier');
create type provider    as enum ('gcash','maya','bank','other','cash');
create type pay_status  as enum ('draft','accepted','needs_review','duplicate','rejected');

create table stores (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 80 and name ~ '\S'),
  timezone text not null default 'Asia/Manila',
  created_at timestamptz not null default now()
);

create table store_members (            -- user_id as key: one store per person in the MVP
  user_id uuid primary key references auth.users on delete restrict,
  store_id uuid not null references stores,
  role member_role not null,
  display_name text not null check (length(trim(display_name)) between 1 and 80 and display_name ~ '\S'),
  active boolean not null default true,
  unique (store_id, user_id)
);

create table store_accounts (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references stores,
  provider provider not null check (provider <> 'cash'),
  account_name text not null,
  last4 text not null check (last4 ~ '^\d{4}$'),   -- never the full number
  active boolean not null default true,
  unique (store_id, id)
);

create table shifts (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null,
  cashier_id uuid not null,
  opened_at timestamptz not null default now(),
  closed_at timestamptz check (closed_at >= opened_at),
  unique (store_id, id),
  foreign key (store_id, cashier_id) references store_members (store_id, user_id)
);
create unique index one_open_shift on shifts (cashier_id) where closed_at is null;
create index on shifts (store_id, opened_at desc);

create table payments (
  id uuid primary key,                                -- made by the phone
  store_id uuid not null,
  shift_id uuid not null,
  created_by uuid not null,
  provider provider,
  provider_name text,                                 -- app or bank name, for 'bank' and 'other'
  store_account_id uuid,
  status pay_status not null default 'draft',
  amount_centavos bigint check (amount_centavos > 0),
  reference_number text,                              -- as shown on the receipt
  reference_key text generated always as
    (nullif(upper(regexp_replace(reference_number,'[^A-Za-z0-9]','','g')),'')) stored,
  recipient_name text,
  recipient_last4 text,
  paid_at timestamptz,                                -- printed on the receipt
  captured_at timestamptz not null default now(),
  image_path text,
  ai_result jsonb,                                    -- original reading, never edited
  ai_model text,
  flags text[] not null default '{}',
  duplicate_of uuid,                                  -- first entry with this reference
  unique (store_id, id),
  foreign key (store_id, shift_id) references shifts (store_id, id),
  foreign key (store_id, created_by) references store_members (store_id, user_id),
  foreign key (store_id, store_account_id) references store_accounts (store_id, id),
  foreign key (store_id, duplicate_of) references payments (store_id, id),
  check (provider is distinct from 'cash'
         or (reference_number is null and image_path is null)),
  check (status not in ('accepted','needs_review')
         or (provider is not null and amount_centavos is not null)),
  check (status <> 'accepted' or provider = 'cash' or reference_key is not null)
);
create unique index one_use_per_reference
  on payments (store_id, provider, reference_key)
  where status in ('accepted','needs_review');
create index on payments (shift_id);
create index on payments (store_id, captured_at desc);
create index on payments (store_id, reference_key);

create table payment_events (           -- who changed what; add only
  id bigint generated always as identity primary key,
  store_id uuid not null,
  payment_id uuid not null,
  actor_id uuid not null,
  action text not null,
  before jsonb, after jsonb, note text,
  created_at timestamptz not null default now(),
  foreign key (store_id, payment_id) references payments (store_id, id)
);
create index on payment_events (payment_id);

create table statement_imports (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null,
  store_account_id uuid not null,
  file_name text not null,
  file_sha256 text not null,
  period_start timestamptz not null,
  period_end timestamptz not null check (period_end >= period_start),
  created_at timestamptz not null default now(),
  unique (store_account_id, file_sha256),
  unique (store_id, id),
  foreign key (store_id, store_account_id) references store_accounts (store_id, id)
);

create table statement_lines (
  id bigint generated always as identity primary key,
  store_id uuid not null,
  import_id uuid not null,
  posted_at timestamptz not null,
  reference_key text,
  amount_centavos bigint not null check (amount_centavos > 0),  -- incoming money only
  description text,
  payment_id uuid unique,               -- one statement line per payment
  match_type text check (match_type in ('reference','manual')),
  check ((payment_id is null) = (match_type is null)),
  foreign key (store_id, import_id) references statement_imports (store_id, id),
  foreign key (store_id, payment_id) references payments (store_id, id)
);
create index on statement_lines (import_id);
create index on statement_lines (store_id, reference_key);
```

Overlapping statements: lines that match an earlier import on account, reference, amount and time are skipped and counted on screen.

### Access rules (RLS)

RLS (row-level security) means Postgres itself decides which rows each user can see, even if app code has a bug. It is on for every table. Two helpers in a private schema, `my_store()` and `is_owner()`, read `store_members` and return nothing for inactive members, so removing a cashier works at once.

| Table | Cashier reads | Owner reads | Direct writes from the browser |
| --- | --- | --- | --- |
| stores, store_members | own store / own row | own store | none |
| store_accounts | own store | own store | owner: insert, update |
| shifts, payments | their own | whole store | **none** |
| payment_events, statement tables | none | whole store | none |
| photos in storage | own payments | whole store | none |

```sql
create policy read_payments on payments for select to authenticated using (
  store_id = (select private.my_store())
  and (created_by = (select auth.uid()) or (select private.is_owner()))
);
```

A cashier can call Supabase directly from the browser, so status changes go only through database functions that check the caller. Each sets an empty `search_path`, and execute rights are removed from everyone else:

- Signed-in users: `create_store`, `open_shift`, `close_shift`, `confirm_payment`, `discard_draft`, `add_cash`, `review_payment`, `set_member_active`, `import_statement`, `link_statement_line`
- Server only (secret key): `start_receipt`, `save_extraction`. A cashier can't forge an AI reading.
- `inviteCashier` also uses the secret key, because creating a login needs it. It checks first that the caller is an active owner, and takes the store from the owner's own row.

The secret key lives in one file, `lib/supabase/admin.ts`, marked `server-only`. Roles come from `store_members`, never from user metadata, which users can edit.

### How `confirm_payment` decides

```
lock the row; is it a draft, and is the caller its cashier
with the shift still open, or the store's owner?
  reference already used in this store + provider? --> duplicate, link to the first one
  any flag?                                        --> needs_review
  otherwise                                        --> accepted
if the unique index refuses the save (two at once) --> duplicate
```

Known limit: two different banks, or two "other" wallets, that show the same reference count as a duplicate. The app name isn't part of the check, because the AI may write one bank's name in two ways, and a reused receipt would then pass.

Flags: `recipient_mismatch`, `recipient_missing`, `reference_missing`, `same_reference_other_provider`, `old_receipt` (over 60 minutes before capture), `future_time`, `typed_by_hand`. Changing an AI-read amount or reference shows an "edited" label to the owner, but does not block.

## Edge cases

| Case | Handling |
| --- | --- |
| Blurry, glare | AI returns `null` for what it can't read and a reason. The screen asks for a retake; typing by hand is allowed and flagged. |
| Not a receipt | `is_receipt: false`, so nothing is prefilled |
| Bad AI JSON, timeout, limit reached | One automatic retry for bad JSON, 20 s timeout, then manual entry. Clear message each time. |
| Text in the photo that instructs the AI | Output is only typed fields, and a person confirms them |
| Two phones, same receipt, same second | The unique index lets one through; the other becomes `duplicate` |
| Double tap, bad connection | Same payment id, so one row |
| First entry was wrong | Owner rejects it, which frees the reference, then accepts the other one |
| Reference read under the wrong provider | `same_reference_other_provider` sends it to review |
| Shift closed during upload | The photo stays as a draft. A cashier must finish or discard drafts before closing. The owner can close a shift that still has drafts, then finish or discard them. Discarded drafts become `rejected` and keep their photo and history. |
| Receipt time has no time zone | Read as the store's time zone |
| Payment near midnight | Totals follow the shift, not the calendar day |
| Cashier's session expired | Sign in again and return to the shift; saved drafts are still there |
| CSV cells starting with `=`, `+`, `-`, `@` | Made safe on export, so a spreadsheet can't run them |

## Reconciliation

The demo accepts one documented CSV format: `date,reference,amount,description`, up to 5,000 rows and 1 MB.

1. Same reference and amount: linked automatically.
2. Same reference, different amount: shown as a problem.
3. No reference match, but same amount within 10 minutes: suggested, and the owner decides.
4. Leftovers: **receipt not in statement** (possible fake) and **statement without receipt** (missed scan).

**Still unknown:** whether GCash and Maya let personal accounts export a CSV, and whether an InstaPay reference looks the same on both sides. Check with real accounts before a real store uses this.

## Services

- **AI:** Google Gemini, called only from `lib/extract.ts`. Local work and tests use a fake one. Google may use free-tier content to improve its products, so no real receipts until paid billing is on.
- **Sign-in:** links in mail open `/auth/confirm`, which needs a button press, because mail apps open links to scan them. That page also sets the password: anyone can sign up with another person's address, and only the person who got the mail may choose the password that works. Changing it later needs a link from the mail or the current password, because staff share phones.
- **Email:** Mailpit catches all mail locally. Online, invites need an SMTP account, because Supabase's own sender only reaches project members.
- **Hosting:** Vercel and hosted Supabase. The free plans are for the demo only.
