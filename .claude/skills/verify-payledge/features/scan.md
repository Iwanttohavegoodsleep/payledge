# Scan

## What it does

A cashier or owner takes a photo of a receipt, or chooses one from the phone. The browser makes it small, the server saves it, and the AI reads it. The person compares the values with the photo, fixes them and saves.

## Start from

Someone with a store. See [store-setup.md](store-setup.md) for an owner and [staff.md](staff.md) for a cashier.

## How to get there

On the home page, press the round **Scan a receipt** button. Each receipt has its own address, `/scan/<payment id>`.

Without a Gemini key, put `GEMINI_STAND_IN=good` in the shell before `npm run verify start`. Every photo then reads as ₱480.00, reference 9018 4421 0093, GCash.

## Steps

1. Open `/scan`. It says "Scan a receipt", with **Take photo** and **Choose from gallery**.
2. Press **Take photo**. A phone opens its back camera. A computer opens a file window.
3. Take or pick a photo that was held upright. It shows upright, and the button now says **Take it again**.
4. Press **Take it again**, and pick another. The new one replaces the old one.
5. Press **Choose from gallery**, and pick a screenshot. It shows.
6. Press **Back**, then go to `/scan` with the browser's Back button. The photo is gone.
7. Choose a photo again and press **Use this photo**. "Same as the photo?" opens, with the photo and three values: **Amount in pesos**, **Reference number** and **Paid with**.
8. Press **Zoom in**, move the photo around, and press **Zoom out**.
9. Change the amount to `1,480.50`. The button says **Save ₱1,480.50**. Press it. "Receipt saved" shows. Reload: ₱1,480.50 is still there.
10. Press **Scan another**, use any photo, and save it with the same reference number, written with other spaces or dashes. "Already used" shows, and **See the first one** opens the first receipt.
11. Press **Scan another**, use any photo, and choose **Bank** or **Other wallet**. An empty field for the name appears, and it must be filled in.

## When the AI fails

Test each stand-in failure (`GEMINI_STAND_IN=blurry`, `timeout`, `limit_reached`, `bad_json`) and a non-receipt photo:

1. **Blurry (`GEMINI_STAND_IN=blurry`):** Scan a photo. "The photo is hard to read" shows with the reason. Type the amount, reference and provider, and save. "Receipt saved" shows with **Typed by hand**.
2. **Not a receipt:** On a draft where `is_receipt` is `false`, "Is this a receipt?" shows. Press **Discard draft**: "This receipt was removed" shows, and the row stays in `payments` with `status = 'removed'`.
3. **Timeout (`GEMINI_STAND_IN=timeout`):** Scan a photo. "Reading timed out" shows. Switch to `GEMINI_STAND_IN=good` (or press **Try reading again**): `POST /api/receipts/<id>/extract` reads the stored photo, prefills the fields, and counts toward `stores.ai_reads`.
4. **Limit reached (`GEMINI_STAND_IN=limit_reached` or 200 daily reads):** "Reading limit reached" shows. Type the details by hand and save; it is marked **Typed by hand**.
5. **Unfinished drafts after signing in again:** Leave a draft open, sign out, and sign back in. On `/`, **Unfinished drafts** lists the draft with a link back to `/scan/<id>` and a **Discard** button.

To check the small file on a computer, open the photo's address (`blob:...`, on the image) in a new tab and save it. It is a JPEG of at most 1600 px on the long side, with its small text still readable and no place in its properties.

## Must not happen

- A file that is not a picture is accepted. It says "That file can't be opened as a photo. Take a photo, or choose a screenshot."
- Closing the camera or the gallery without choosing removes the photo that was there.
- A photo is on its side, mirrored, or has black where a screenshot was see-through.
- Someone signed out, or without a store, sees the page.
- Someone else saves the receipt. The owner sees "Not checked yet", and another store "There is no receipt here".
- An entry is saved without an amount, a reference number or what it was paid with.
- A double tap, or sending again after a lost connection, makes a second entry.
- The screen says that money was received.

## Rows

    npm run verify sql "select status, amount_centavos, reference_number, provider, provider_name, duplicate_of, ai_result from payments order by captured_at"

`ai_result` keeps what the AI read, also after a value was changed.

## Watch out

- Use made-up receipts only.
- Try a real iPhone and a real Android phone too. A computer can't show how a camera stores its photos.
- iPhone photos in the HEIC format open on an iPhone. Many other browsers can't read them, and show the message above.
