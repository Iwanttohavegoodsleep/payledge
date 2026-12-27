export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col gap-8 px-6 pt-16 pb-12 md:pt-28">
      <p className="font-medium">Payledge</p>
      {children}
    </main>
  );
}
