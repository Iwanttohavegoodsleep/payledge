import type { ReactNode } from "react";
import { Sheet } from "@/components/sheet";

export default function SheetLayout({ children }: { children: ReactNode }) {
  return <Sheet fill>{children}</Sheet>;
}
