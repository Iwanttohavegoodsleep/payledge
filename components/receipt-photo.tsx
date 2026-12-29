"use client";

import { Camera, Image as Picture } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useTransition, type ChangeEvent } from "react";
import { Button } from "@/components/ui/button";
import { newId } from "@/lib/new-id";
import { shrinkPhoto } from "@/lib/photo";

/** The id is made here, once for each photo, so sending it again after a bad connection can't save it twice. */
type Photo = { id: string; file: Blob };
type Step = "empty" | "working" | "failed" | Photo;

const problems: Record<number, string> = {
  401: "You are signed out. Sign in, then scan the receipt again.",
  403: "You are not in a store any more. Ask the owner.",
  413: "This photo is too big. Take it again.",
  415: "That file can't be used as a photo. Take it again.",
};

/** Take or choose a photo of a receipt, see it, and send it to be read. Starts again when the page is left, because staff share phones. */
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
  const [uploading, setUploading] = useState(false);
  const [opening, startOpening] = useTransition();
  const sending = uploading || opening;
  const [error, setError] = useState("");
  const router = useRouter();
  const ready = typeof step === "object";
  // Leaving the page while a photo is on its way must not bring the person back.
  useEffect(() => () => void newest.current++, []);

  async function pick({ target }: ChangeEvent<HTMLInputElement>) {
    const file = target.files?.[0];
    // Without this, choosing the same file again does nothing.
    target.value = "";
    if (!file) return;
    const turn = ++newest.current;
    setStep("working");
    setError("");
    const result = await shrinkPhoto(file).then(
      (small) => ({ id: newId(), file: small }),
      () => "failed" as const,
    );
    // A slow photo must not replace one that was chosen after it.
    if (turn === newest.current) setStep(result);
  }

  async function send({ id, file }: Photo) {
    const turn = newest.current;
    setUploading(true);
    setError("");
    const form = new FormData();
    form.set("id", id);
    form.set("photo", file, "receipt.jpg");
    const response = await fetch("/api/receipts", { method: "POST", body: form }).catch(() => null);
    if (turn !== newest.current) return;
    setUploading(false);
    // Also when the AI couldn't read it: the photo is saved, and the next page says why and asks for the values.
    if (response?.ok) {
      const problem = (await response.json().catch(() => null))?.problem;
      return startOpening(() => {
        router.push(problem ? `/scan/${id}?problem=${problem}` : `/scan/${id}`);
        // Or the Back button shows the home page as it was, without this receipt.
        router.refresh();
      });
    }
    setError(
      !response
        ? "Check your connection, then try again."
        : (problems[response.status] ?? "We couldn't send the photo. Try again in a minute."),
    );
  }

  return (
    <div className="relative flex flex-1 flex-col gap-4">
      {/* Always here, because screen readers only read out changes in a place they already know. */}
      <p role="status" className="sr-only">
        {sending ? "Reading the receipt" : ready ? "The photo is ready" : step === "working" ? "Getting the photo ready" : ""}
      </p>
      <div className="grid min-h-72 flex-1 place-items-center rounded-xl bg-muted p-4 text-center">
        {ready ? (
          <Preview photo={step.file} />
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
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      <div className="grid gap-2">
        {ready && (
          <Button size="lg" disabled={sending} onClick={() => send(step)}>
            {sending ? "Reading the receipt" : "Use this photo"}
          </Button>
        )}
        <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={pick} />
        <input ref={gallery} type="file" accept="image/*" hidden onChange={pick} />
        <Button size="lg" variant={ready ? "secondary" : "default"} disabled={sending} onClick={() => camera.current?.click()}>
          <Camera aria-hidden />
          {ready ? "Take it again" : "Take photo"}
        </Button>
        <Button size="lg" variant="secondary" disabled={sending} onClick={() => gallery.current?.click()}>
          <Picture aria-hidden />
          Choose from gallery
        </Button>
        <p className="pt-1 text-center text-xs text-pretty text-muted-foreground">
          Google&apos;s AI reads the photo. Only you and the store&apos;s owner can see it here, and it is deleted after 7 days. Cover names
          and account numbers if you can.
        </p>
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
