# Scan

## What it does

A cashier or owner takes a photo of a receipt, or chooses one from the phone. The browser makes it small, the server saves it, and the AI reads it. The person compares the values with the photo, fixes them and saves.

## Start from

Someone with a store. See [store-setup.md](store-setup.md) for an owner and [staff.md](staff.md) for a cashier.

## How to get there

On the home page, press the round **Scan a receipt** button. Each receipt has its own address, `/scan/<payment id>`.

Without a Gemini key, put `GEMINI_STAND_IN=good` in the shell before `npm run verify start`. Every photo then reads as ₱480.00, reference 9018 4421 0093, GCash.

## Steps

1. Open `/scan`. It says "Scan a receipt", with **Take photo**, **Choose from gallery**, and a note on who reads and sees the photo and when it is deleted.
2. Press **Take photo**. A phone opens its back camera. A computer opens a file window.
3. Take or pick a photo that was held upright. It shows upright, and the button now says **Take it again**.
4. Press **Take it again**, and pick another. The new one replaces the old one.
5. Press **Choose from gallery**, and pick a screenshot. It shows.
6. Press **Back**, then go to `/scan` with the browser's Back button. The photo is gone.
7. Choose a photo again and press **Use this photo**. "Same as the photo?" opens, with the photo and three values: **Amount in pesos**, **Reference number** and **Paid with**.
8. Press **Zoom in**, move the photo around, and press **Zoom out**.
9. Change the amount to `1,480.50`. The button says **Save ₱1,480.50**. Press it. "Receipt saved" shows. Reload: ₱1,480.50 is still there.
10. A receipt that was already used: see [duplicates.md](duplicates.md).
11. Press **Scan another**, use any photo, and choose **Bank** or **Other wallet**. An empty field for the name appears, and it must be filled in.

To check the small file on a computer, open the photo's address (`blob:...`, on the image) in a new tab and save it. It is a JPEG of at most 1600 px on the long side, with its small text still readable and no place in its properties.

## When the AI fails

A photo file that contains the text `stand-in:blurry` gets that answer from the stand-in. The others are `not_a_receipt`, `bad_json`, `limit_reached` and `timeout`. The page shrinks photos, which removes the text, so send such a file to `POST /api/receipts` with the session's cookies, and open `/scan/<payment id>?problem=<problem in the answer>`.

| Failure | The screen says | Read it again |
| --- | --- | --- |
| Blurry | "We couldn't read the amount and the reference number", or only the one that is missing | No |
| Not a receipt | "Is this a receipt?" | No |
| 20 seconds without an answer | "Reading took too long" | Yes |
| Gemini's own limit | "Too many receipts at once" | Yes |
| 25 readings in the store today, or 100 in all stores | "No more readings today" | No |
| Anything else | "This receipt was not read" | Yes |

For each one:

1. Type the values and save. "Receipt saved" shows, with "Typed by hand".
2. Or press **Take it again**. The scan page opens, and the old photo is put away.
3. Or press **Discard**. It asks first. **Keep it** changes nothing, and the second **Discard** goes to the home page.

4. Or press **Finish it later**. The home page opens.

Then leave a receipt without saving. The home page lists it under "Not saved yet". Sign out and in again: it is still there. Open it and save or discard it: it is gone from the list.

## Must not happen

- A file that is not a picture is accepted. It says "That file can't be opened as a photo. Take a photo, or choose a screenshot."
- Closing the camera or the gallery without choosing removes the photo that was there.
- A photo is on its side, mirrored, or has black where a screenshot was see-through.
- Someone signed out, or without a store, sees the page.
- Someone else saves the receipt. The owner sees "Not checked yet", and another store "There is no receipt here".
- An entry is saved without an amount, a reference number or what it was paid with.
- A double tap, or sending again after a lost connection, makes a second entry.
- The screen says that money was received.
- A failed reading loses the photo, or leaves someone without a way to go on.
- An owner finds a cashier's unfinished receipt in their own list.
- **Read it again** doesn't count for the readings of the day (`select ai_reads from stores`, `select * from private.ai_days`).
- A photo is still there after 7 days and the daily cleanup, or its receipt lost its values. To try it, set `CRON_SECRET` before the start, and send `GET /api/cleanup` with `Authorization: Bearer <CRON_SECRET>`.

## Rows

    npm run verify sql "select status, amount_centavos, reference_number, provider, provider_name, duplicate_of, ai_result from payments order by captured_at"

`ai_result` keeps what the AI read, also after a value was changed.

## Watch out

- Use made-up receipts only.
- Try a real iPhone and a real Android phone too. A computer can't show how a camera stores its photos.
- iPhone photos in the HEIC format open on an iPhone. Many other browsers can't read them, and show the message above.
