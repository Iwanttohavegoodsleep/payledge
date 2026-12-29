import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { inviteCashier } from "@/app/(app)/staff/actions";
import { AuthForm } from "@/components/auth-form";
import { requireMember } from "@/lib/auth/member";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Staff | Payledge" };

async function Staff() {
  const { role } = await requireMember();
  if (role !== "owner") redirect("/");
  const { data: cashiers, error } = await (await createClient()).rpc("list_cashiers");
  if (error) throw new Error(`Could not read the cashiers: ${error.code}`);
  const waiting = cashiers.filter(({ joined }) => !joined).length;

  return (
      <div className="grid items-start gap-8 md:grid-cols-[minmax(0,1fr)_20rem]">
        <section className="grid gap-6">
          <div>
            <h1 className="total">
              {cashiers.length === 0 ? "No cashiers yet" : cashiers.length === 1 ? "1 cashier" : `${cashiers.length} cashiers`}
            </h1>
            <p className="text-muted-foreground">
              {cashiers.length === 0
                ? "Invite one. They sign in on their own phone."
                : waiting === 0
                  ? "Everyone has joined"
                  : `${waiting} ${waiting === 1 ? "has" : "have"} not joined yet`}
            </p>
          </div>
          {cashiers.length > 0 && (
            <ul className="border-t">
              {cashiers.map(({ user_id, display_name, email, joined }) => (
                <li key={user_id} className="flex items-center gap-3 border-b py-3">
                  <span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-full bg-muted font-medium uppercase">
                    {[...display_name.trim()][0]}
                  </span>
                  <div className="min-w-0 flex-1 wrap-anywhere">
                    <p>{display_name}</p>
                    <p className="text-xs text-muted-foreground">{email}</p>
                  </div>
                  {!joined && <p className="shrink-0 text-xs text-muted-foreground">Not joined yet</p>}
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="grid gap-4 rounded-xl bg-muted p-5">
          <h2 className="text-lg font-medium tracking-tight">Invite a cashier</h2>
          <AuthForm
            action={inviteCashier}
            button="Send invite"
            busy="Sending invite"
            names={[
              { name: "name", label: "Name", autoComplete: "off" },
              { name: "email", label: "Email", autoComplete: "off", type: "email" },
            ]}
          />
        </section>
      </div>
  );
}

export default function StaffPage() {
  return (
    <Suspense fallback={<p className="text-muted-foreground">Loading</p>}>
      <Staff />
    </Suspense>
  );
}
