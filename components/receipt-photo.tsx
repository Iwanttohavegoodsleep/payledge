"use client";

import { Camera, Image as Picture } from "lucide-react";
import { useCallback, useLayoutEffect, useRef, useState, type ChangeEvent } from "react";
import { Button } from "@/components/ui/button";
import { shrinkPhoto } from "@/lib/photo";

type Step = "empty" | "working" | "failed" | Blob;

/** Take or choose a photo of a receipt, and see it. Starts again when the page is left, because staff share phones. */
export function ReceiptPhoto() {
  const [visit, setVisit] = useState(0);
  useLayoutEffect(() => () => setVisit((number) => number + 1), []);
  return <Picker key={visit} />;
}

function Picker() {
  const [step, setStep] = useState<Step>("empty");
  const camera = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);
  const newest = useRef(0);
  const ready = step instanceof Blob;

  async function pick({ target }: ChangeEvent<HTMLInputElement>) {
    const file = target.files?.[0];
    // Without this, choosing the same file again does nothing.
    target.value = "";
    if (!file) return;
    const turn = ++newest.current;
    setStep("working");
    const result = await shrinkPhoto(file).catch(() => "failed" as const);
    // A slow photo must not replace one that was chosen after it.
    if (turn === newest.current) setStep(result);
  }

  return (
    <div className="relative flex flex-1 flex-col gap-4">
      {/* Always here, because screen readers only read out changes in a place they already know. */}
      <p role="status" className="sr-only">
        {ready ? "The photo is ready" : step === "working" ? "Getting the photo ready" : ""}
      </p>
      <div className="grid min-h-72 flex-1 place-items-center rounded-xl bg-muted p-4 text-center">
        {ready ? (
          <Preview photo={step} />
        ) : step === "working" ? (
          <p aria-hidden className="text-muted-foreground">
            Getting the photo ready
          </p>
        ) : step === "failed" ? (
          <p role="alert" className="max-w-72 text-destructive">
            That file can&apos;t be opened as a photo. Take a photo, or choose a screenshot.
          </p>
        ) : (
          <p className="max-w-72 text-muted-foreground">Fit the whole receipt in the photo, and hold the phone still.</p>
        )}
      </div>
      <div className="grid gap-2">
        <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={pick} />
        <input ref={gallery} type="file" accept="image/*" hidden onChange={pick} />
        <Button size="lg" variant={ready ? "secondary" : "default"} onClick={() => camera.current?.click()}>
          <Camera aria-hidden />
          {ready ? "Take it again" : "Take photo"}
        </Button>
        <Button size="lg" variant="secondary" onClick={() => gallery.current?.click()}>
          <Picture aria-hidden />
          Choose from gallery
        </Button>
      </div>
    </div>
  );
}

function Preview({ photo }: { photo: Blob }) {
  // The address keeps the photo in memory, so it goes away together with the image.
  const show = useCallback(
    (image: HTMLImageElement) => {
      const url = URL.createObjectURL(photo);
      image.src = url;
      return () => {
        image.removeAttribute("src");
        URL.revokeObjectURL(url);
      };
    },
    [photo],
  );
  // eslint-disable-next-line @next/next/no-img-element -- the photo is only in this browser, so the server can't resize it
  return <img ref={show} alt="Your receipt photo" className="max-h-[60svh] max-w-full" />;
}
