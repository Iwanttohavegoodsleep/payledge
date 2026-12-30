/** The name of the app, with a small receipt. `app/icon.svg` is the same drawing. */
export function Brand() {
  return (
    <span className="inline-flex items-center gap-2 text-xl font-medium tracking-tight">
      <svg aria-hidden viewBox="5 1 22 30" className="h-6 shrink-0 max-[359px]:hidden">
        <path
          d="M5 5a4 4 0 0 1 4-4h14a4 4 0 0 1 4 4v26l-3.67-3.5L19.67 31 16 27.5 12.33 31l-3.66-3.5L5 31z"
          className="fill-foreground"
        />
        <path d="M11 9.5h10M11 15h10M11 20.5h5" className="stroke-background" strokeWidth="2.4" strokeLinecap="round" />
      </svg>
      Payledge
    </span>
  );
}
