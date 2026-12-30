import type { ReactNode } from "react";

/** A white card on the grey page. A phone has no room for the edges, so there it is only space. */
export const card = "md:rounded-xl md:bg-background md:p-7";

/** A page that is one white card, as high as what is in it, or as the window with `fill`. */
export function Sheet({ children, fill }: { children: ReactNode; fill?: boolean }) {
  return <div className={`flex flex-col ${fill ? "flex-1" : "max-md:flex-1"} ${card}`}>{children}</div>;
}
