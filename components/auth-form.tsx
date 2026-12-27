"use client";

import { useActionState, useEffect, useId, useLayoutEffect, useState } from "react";
import type { AuthState } from "@/app/(auth)/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type Props = {
  action: (state: AuthState, form: FormData) => Promise<AuthState>;
  button: string;
  busy: string;
  email?: boolean;
  /** "new" also shows the rule, and lets the phone suggest a password. */
  password?: "current" | "new";
  hidden?: Record<string, string>;
  quiet?: boolean;
};

/** Next.js keeps visited pages in the background. Start again when this one is left, so nobody finds what was typed. */
export function AuthForm(props: Props) {
  const [visit, setVisit] = useState(0);
  useLayoutEffect(() => () => setVisit((number) => number + 1), []);
  return <Form key={visit} {...props} />;
}

function Form({ action, button, busy, email, password, hidden = {}, quiet }: Props) {
  const [state, submit, pending] = useActionState(action, {});
  const id = useId();
  useEffect(() => {
    if (state.go) window.location.replace(state.go);
  }, [state]);

  if (state.notice) return <p role="status">{state.notice}</p>;

  const waiting = pending || !!state.go;
  const problem = (field: AuthState["field"]) =>
    state.field === field ? { "aria-invalid": true, "aria-describedby": `${id}-error` } : {};

  return (
    <form action={submit} className="grid gap-4">
      {Object.entries(hidden).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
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
            defaultValue={state.email}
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
      <Button type="submit" variant={quiet ? "secondary" : "default"} disabled={waiting}>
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
