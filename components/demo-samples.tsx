"use client";

import { useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState, useTransition } from "react";
import { demoSamples } from "@/lib/demo";

type Props = { scan: (picture: string) => Promise<{ id: string } | { error: string }> };

/** The demo's scan page: made-up receipts to pick from, instead of a camera. Starts again when the page is left. */
export function DemoSamples(props: Props) {
  const [visit, setVisit] = useState(0);
  useLayoutEffect(() => () => setVisit((number) => number + 1), []);
  return <Samples key={visit} {...props} />;
}

function Samples({ scan }: Props) {
  const router = useRouter();
  const [scanning, setScanning] = useState(false);
  const [opening, startOpening] = useTransition();
  const busy = scanning || opening;
  const [picked, setPicked] = useState("");
  const [error, setError] = useState("");
  const visits = useRef(0);
  // Leaving the page during a scan must not bring the person back.
  useEffect(() => () => void visits.current++, []);

  // Not all in one transition: React would then hold back a press on "Back" until the scan is done.
  async function pick(picture: string) {
    const visit = visits.current;
    setPicked(picture);
    setError("");
    setScanning(true);
    const answer = await scan(picture).catch((error: unknown) => {
      // The browser throws a TypeError when it can't reach the server. Anything else, such as a redirect, is for Next.js.
      if (!(error instanceof TypeError)) throw error;
      return { error: "Check your connection, then try again." };
    });
    if (visit !== visits.current) return;
    setScanning(false);
    if ("error" in answer) return setError(answer.error);
    startOpening(() => {
      router.push(`/scan/${answer.id}`);
      // Or the Back button shows the home page as it was, without this receipt.
      router.refresh();
    });
  }

  return (
    <div className="grid gap-4">
      <p className="text-muted-foreground">
        Pick a made-up receipt. In your own store, you take a photo of the customer&apos;s phone here.
      </p>
      {/* Always here, because screen readers only read out changes in a place they already know. */}
      <p role="status" className="sr-only">
        {busy ? "Reading the receipt" : ""}
      </p>
      {error && !busy && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      <ul className="grid gap-2">
        {demoSamples.map(({ picture, name, text }) => (
          <li key={picture}>
            <button
              type="button"
              disabled={busy}
              onClick={() => pick(picture)}
              className="flex w-full items-center gap-4 rounded-xl bg-muted p-3 text-left transition-colors duration-[140ms] hover:bg-border focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-55 motion-reduce:transition-none"
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- already small, and also shown big on the next page */}
              <img src={`/demo/${picture}.jpg`} alt="" width={750} height={1000} className="h-24 w-18 shrink-0 rounded-lg object-cover" />
              <span className="grid min-w-0 gap-0.5">
                <span className="font-medium">{busy && picked === picture ? "Reading the receipt" : name}</span>
                <span className="text-muted-foreground">{text}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
