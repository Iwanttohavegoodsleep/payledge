import type { CSSProperties } from "react";
import type { Provider } from "@/lib/check";

/** The ways to pay, always in this order, with the name of the whole group. */
export const payKinds = { gcash: "GCash", maya: "Maya", bank: "Banks", other: "Other wallets" } as const satisfies Record<Provider, string>;
export const payOrder = Object.keys(payKinds) as Provider[];

/** Gives an element `--pay`, the colour of this way to pay. Use it on a mark beside the name, never on text. */
export const payColor = (provider: Provider | null) => ({ "--pay": `var(--pay-${provider ?? "other"})` }) as CSSProperties;
