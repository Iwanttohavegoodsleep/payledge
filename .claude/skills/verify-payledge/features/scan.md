# Scan

## What it does

A cashier or owner takes a photo of a receipt, or chooses one from the phone. The browser makes it small before anything is sent.

It stops at the preview for now: nothing is uploaded or saved.

## Start from

Someone with a store. See [store-setup.md](store-setup.md) for an owner and [staff.md](staff.md) for a cashier.

## How to get there

Open `/scan` by hand. No page links to it yet.

## Steps

1. Open `/scan`. It says "Scan a receipt", with **Take photo** and **Choose from gallery**.
2. Press **Take photo**. A phone opens its back camera. A computer opens a file window.
3. Take or pick a photo that was held upright. It shows upright, and the button now says **Take it again**.
4. Press **Take it again**, and pick another. The new one replaces the old one.
5. Press **Choose from gallery**, and pick a screenshot. It shows.
6. Press **Back**, then go to `/scan` with the browser's Back button. The photo is gone.

To check the small file on a computer, open the photo's address (`blob:...`, on the image) in a new tab and save it. It is a JPEG of at most 1600 px on the long side, with its small text still readable and no place in its properties.

## Must not happen

- A file that is not a picture is accepted. It says "That file can't be opened as a photo. Take a photo, or choose a screenshot."
- Closing the camera or the gallery without choosing removes the photo that was there.
- A photo is on its side, mirrored, or has black where a screenshot was see-through.
- Someone signed out, or without a store, sees the page.

## Rows

None. Nothing is stored yet.

## Watch out

- Use made-up receipts only.
- Try a real iPhone and a real Android phone too. A computer can't show how a camera stores its photos. Phones need a page on `https`.
- iPhone photos in the HEIC format open on an iPhone. Many other browsers can't read them, and show the message above.
