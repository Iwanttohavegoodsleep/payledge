"use client";

import { ChevronDown } from "lucide-react";
import { startTransition, useActionState, useId, useLayoutEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { needsName, providers, sameUse, type CheckState } from "@/lib/check";
import { toCentavos, toPesos } from "@/lib/money";

type Values = { amount: string; reference: string; provider: string; name: string };
type Props = {
  action: (state: CheckState, form: FormData) => Promise<CheckState>;
  start: Values;
  /** When and by whom the receipt that the AI read was saved before, such as "at 2:14 PM by Ana". */
  used?: string;
};

/** What the AI read, to compare with the photo and fix. Starts again when the page is left, because staff share phones. */
export function CheckForm(props: Props) {
  const [visit, setVisit] = useState(0);
  useLayoutEffect(() => () => setVisit((number) => number + 1), []);
  return <Form key={visit} {...props} />;
}

function Form({ action, start, used }: Props) {
  const [values, setValues] = useState(start);
  // When the photo is read later, fill in what the person did not touch, and keep what they typed.
  const [filled, setFilled] = useState(start);
  if ((Object.keys(start) as (keyof Values)[]).some((name) => start[name] !== filled[name])) {
    setFilled(start);
    const pick = (name: keyof Values) => (values[name] === filled[name] ? start[name] : values[name]);
    const provider = pick("provider");
    setValues({
      amount: pick("amount"),
      reference: pick("reference"),
      provider,
      name: provider === start.provider ? pick("name") : values.name,
    });
  }
  const [state, submit, pending] = useActionState(async (previous: CheckState, form: FormData): Promise<CheckState> => {
    try {
      return await action(previous, form);
    } catch (error) {
      // The browser throws a TypeError when it can't reach the server. Anything else, such as a redirect, is for Next.js.
      if (!(error instanceof TypeError)) throw error;
      return { error: "Check your connection, then try again." };
    }
  }, {});
  // Not `action` on the form: React then resets the fields, and "Paid with" would show the old choice again.
  function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = new FormData(event.currentTarget);
    startTransition(() => submit(form));
  }
  const id = useId();
  const centavos = toCentavos(values.amount);

  const field = (name: keyof Values) => ({
    id: `${id}-${name}`,
    name,
    value: values[name],
    onChange: ({ target }: { target: { value: string } }) =>
      setValues((now) => ({
        ...now,
        // The name of one bank or app says nothing about another.
        ...(name === "provider" && { name: target.value === start.provider ? start.name : "" }),
        [name]: target.value,
      })),
    ...(state.field === name && { "aria-invalid": true, "aria-describedby": `${id}-error` }),
  });
  const label = (name: keyof Values, text: string) => <label htmlFor={`${id}-${name}`}>{text}</label>;

  return (
    <form onSubmit={send} noValidate className="grid gap-4">
      {/* Goes away when the person fixes a digit that the AI misread. Saving checks the new number. */}
      {used && (
        // The box stays, because screen readers only tell what changes inside it. Empty, it takes no room.
        <div role="status" className="grid gap-1.5 empty:-mb-4">
          {sameUse(start, values) && (
            <>
              <p className="font-medium text-destructive wrap-anywhere">Already saved {used}</p>
              <p className="text-muted-foreground">
                Ask the customer for the new payment before handing over the items. If the reference number below is not the one
                in the photo, fix it.
              </p>
            </>
          )}
        </div>
      )}
      <div className="grid gap-1.5">
        {label("amount", "Amount in pesos")}
        <Input {...field("amount")} inputMode="decimal" autoComplete="off" required className="tabular-nums" />
      </div>
      <div className="grid gap-1.5">
        {label("reference", "Reference number")}
        <Input {...field("reference")} autoComplete="off" autoCapitalize="characters" spellCheck={false} required className="tabular-nums" />
      </div>
      <div className="grid gap-1.5">
        {label("provider", "Paid with")}
        <div className="relative">
          <select
            {...field("provider")}
            required
            className="h-11 w-full appearance-none rounded-lg border border-input bg-background pr-10 pl-3 text-base outline-2 -outline-offset-2 outline-transparent hover:bg-muted focus-visible:outline-ring aria-invalid:border-destructive"
          >
            <option value="" disabled>
              Choose
            </option>
            {Object.entries(providers).map(([value, text]) => (
              <option key={value} value={value}>
                {text}
              </option>
            ))}
          </select>
          <ChevronDown aria-hidden className="pointer-events-none absolute top-3.5 right-3 size-4 text-muted-foreground" />
        </div>
      </div>
      {needsName(values.provider) && (
        <div className="grid gap-1.5">
          {label("name", values.provider === "bank" ? "Name of the bank" : "Name of the app")}
          <Input {...field("name")} autoComplete="off" required />
        </div>
      )}
      {state.error && (
        <p role="alert" id={`${id}-error`} className="text-destructive">
          {state.error}
        </p>
      )}
      <Button type="submit" size="lg" disabled={pending}>
        {pending ? "Saving" : centavos ? `Save ${toPesos(centavos)}` : "Save"}
      </Button>
    </form>
  );
}
