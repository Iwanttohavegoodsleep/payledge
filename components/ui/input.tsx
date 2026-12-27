import { cn } from "cn"

function Input({ className, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      data-slot="input"
      className={cn(
        "h-11 w-full min-w-0 rounded-lg border border-input bg-background px-3 text-base outline-2 -outline-offset-2 outline-transparent hover:bg-muted focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-55 aria-invalid:border-destructive",
        className
      )}
      {...props}
    />
  )
}

export { Input }
