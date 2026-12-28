"use client";

import { useActionState, useEffect, useId, useLayoutEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export type FormState = {
  error?: string;
  /** The field the error is about. */
  field?: string;
  /** Replaces the form: what happens next. */
  notice?: string;
  /** Shown above the form, which is empty again for the next one. */
  sent?: string;
  /** What was typed, to show it again. Never a password. */
  values?: Record<string, string>;
  offerResend?: boolean;
  /** Where to go now, with a full page load, so nothing typed stays in a hidden page. */
  go?: string;
};

type Props = {
  action: (state: FormState, form: FormData) => Promise<FormState>;
  button: string;
  busy: string;
  email?: boolean;
  /** "new" also shows the rule, and lets the phone suggest a password. */
  password?: "current" | "new";
  names?: { name: string; label: string; autoComplete: string; type?: "email" }[];
  hidden?: Record<string, string>;
  quiet?: boolean;
  /** A quiet button for a grey panel. */
  onPanel?: boolean;
};

/** Next.js keeps visited pages in the background. Start again when this one is left, so nobody finds what was typed. */
export function AuthForm(props: Props) {
  const [visit, setVisit] = useState(0);
  useLayoutEffect(() => () => setVisit((number) => number + 1), []);
  return <Form key={visit} {...props} />;
}

function Form({ action, button, busy, email, password, names = [], hidden = {}, quiet, onPanel }: Props) {
  const [state, submit, pending] = useActionState(async (previous: FormState, form: FormData): Promise<FormState> => {
    try {
      return await action(previous, form);
    } catch (error) {
      // The browser throws a TypeError when it can't reach the server. Anything else, such as a redirect, is for Next.js.
      if (!(error instanceof TypeError)) throw error;
      const typed = ["email", ...names.map(({ name }) => name)];
      return {
        error: "Check your connection, then try again.",
        values: Object.fromEntries(typed.map((name) => [name, String(form.get(name) ?? "")])),
      };
    }
  }, {});
  const id = useId();
  useEffect(() => {
    if (state.go) window.location.replace(state.go);
  }, [state]);

  if (state.notice) return <p role="status">{state.notice}</p>;

  const waiting = pending || !!state.go;
  const problem = (field: string) =>
    state.field === field ? { "aria-invalid": true, "aria-describedby": `${id}-error` } : {};

  return (
    <form action={submit} className="grid gap-4">
      {state.sent && (
        <p role="status" className="wrap-anywhere">
          {state.sent}
        </p>
      )}
      {Object.entries(hidden).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      {names.map(({ name, label, autoComplete, type }) => (
        <div key={name} className="grid gap-1.5">
          <label htmlFor={`${id}-${name}`}>{label}</label>
          <Input
            id={`${id}-${name}`}
            name={name}
            type={type}
            autoComplete={autoComplete}
            {...(type === "email" && { autoCapitalize: "none", spellCheck: false })}
            required
            defaultValue={state.values?.[name]}
            {...problem(name)}
          />
        </div>
      ))}
      {email && (
        <div className="grid gap-1.5">
          <label htmlFor={`${id}-email`}>Email</label>
          <Input
            id={`${id}-email`}
            name="email"
            type="email"
            autoComplete={password === "current" ? "username" : "email"}
            autoCapitalize="none"
            spellCheck={false}
            required
            defaultValue={state.values?.email}
            {...problem("email")}
          />
        </div>
      )}
      {password && (
        <div className="grid gap-1.5">
          <label htmlFor={`${id}-password`}>{password === "new" ? "Password, at least 8 characters" : "Password"}</label>
          <Input
            id={`${id}-password`}
            name="password"
            type="password"
            autoComplete={`${password}-password`}
            required
            {...problem("password")}
          />
        </div>
      )}
      {state.error && (
        <p role="alert" id={`${id}-error`} className="text-destructive">
          {state.error}
        </p>
      )}
      <Button type="submit" variant={onPanel ? "outline" : quiet ? "secondary" : "default"} disabled={waiting}>
        {waiting ? busy : button}
      </Button>
      {state.offerResend && (
        <Button type="submit" name="intent" value="resend" variant="secondary" formNoValidate disabled={waiting}>
          Send the link again
        </Button>
      )}
    </form>
  );
}
