"use client";

import { Popover } from "@base-ui/react/popover";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { useEffect, useLayoutEffect, useState } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { PopoverSheet } from "@/components/ui/popover";
import { firstMonth, formatDayLabel, monthOf, shiftDay, shiftMonth, weeksOf } from "@/lib/calendar";

const weekdays = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
// No day in the address for today, or the page would stay on it after midnight.
const linkTo = (day: string, today: string) => (day === today ? "/" : `/?day=${day}`);
const monthName = (month: string) =>
  new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "long", year: "numeric" }).format(new Date(`${month}-01T00:00:00Z`));
/** With the year when it is not this one. */
const dayName = (day: string, today: string) =>
  day.slice(0, 4) === today.slice(0, 4) ? formatDayLabel(day) : `${formatDayLabel(day)}, ${day.slice(0, 4)}`;

type Props = { day: string; today: string };

/** The day of the list: one day back or forward, or any day from a calendar. */
export function DayPicker({ day, today }: Props) {
  const [open, setOpen] = useState(false);
  // Next.js keeps a page that was left. Close the calendar, or it would be open when someone comes back.
  useLayoutEffect(() => () => setOpen(false), []);
  // The Back button to another day keeps this page, and only changes the day.
  const [openedOn, setOpenedOn] = useState(day);
  if (openedOn !== day) {
    setOpenedOn(day);
    setOpen(false);
  }
  const arrow = buttonVariants({ variant: "ghost", size: "icon", className: "md:hover:bg-background" });
  return (
    <div className="flex items-center whitespace-nowrap max-md:-mr-3">
      <Link href={linkTo(shiftDay(day, -1), today)} aria-label="Day before" className={arrow}>
        <ChevronLeft aria-hidden className="size-5" />
      </Link>
      <Popover.Root open={open} onOpenChange={setOpen}>
        <Popover.Trigger render={<Button variant="secondary" className="px-3.5 font-normal tabular-nums md:bg-background md:aria-expanded:bg-background" />}>
          <CalendarDays aria-hidden className="text-muted-foreground" />
          <span className="sr-only">Choose a day, now </span>
          {day === today ? formatDayLabel(day).replace(/^\w+/, "Today") : dayName(day, today)}
        </Popover.Trigger>
        <PopoverSheet label="Choose a day">
          <Calendar day={day} today={today} close={() => setOpen(false)} />
        </PopoverSheet>
      </Popover.Root>
      {day === today ? (
        <span aria-label="Next day" aria-disabled="true" className="grid size-11 place-items-center text-muted-foreground/50">
          <ChevronRight aria-hidden className="size-5" />
        </span>
      ) : (
        <Link href={linkTo(shiftDay(day, 1), today)} aria-label="Next day" className={arrow}>
          <ChevronRight aria-hidden className="size-5" />
        </Link>
      )}
    </div>
  );
}

/** Keeps the keyboard's place when the last month is reached and the button turns off. */
const monthArrow = { variant: "ghost", size: "icon", focusableWhenDisabled: true, className: "aria-disabled:opacity-55" } as const;

function Calendar({ day, today, close }: Props & { close: () => void }) {
  const [month, setMonth] = useState(monthOf(day));
  const [found, setFound] = useState<{ month: string; days?: Record<string, number> }>();

  useEffect(() => {
    const left = new AbortController();
    fetch(`/api/receipt-days?month=${month}`, { signal: left.signal })
      .then(async (response) => setFound({ month, days: response.ok ? (await response.json()).days : undefined }))
      .catch(() => left.signal.aborted || setFound({ month }));
    return () => left.abort();
  }, [month]);

  const now = found?.month === month ? found : undefined;
  const status = !now
    ? "Looking for receipts"
    : !now.days
      ? "We couldn't check which days have receipts. You can still open any day."
      : Object.keys(now.days).length
        ? "A dot means the day has receipts."
        : "No receipts in this month.";

  return (
    <div className="w-77 max-w-full">
      <div className="flex items-center justify-between">
        <Button {...monthArrow} aria-label="Month before" disabled={month <= firstMonth} onClick={() => setMonth(shiftMonth(month, -1))}>
          <ChevronLeft aria-hidden className="size-5" />
        </Button>
        <h2 aria-live="polite" className="text-base font-medium">
          {monthName(month)}
        </h2>
        <Button {...monthArrow} aria-label="Next month" disabled={month >= monthOf(today)} onClick={() => setMonth(shiftMonth(month, 1))}>
          <ChevronRight aria-hidden className="size-5" />
        </Button>
      </div>
      <table className="w-full table-fixed text-center tabular-nums">
        <thead>
          <tr>
            {weekdays.map((name) => (
              <th key={name} scope="col" abbr={name} className="h-8 text-xs font-normal text-muted-foreground">
                {name.slice(0, 2)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeksOf(month).map((week, index) => (
            <tr key={index}>
              {week.map((date, cell) => (
                <td key={cell} className="h-11 p-0">
                  {date && <Day date={date} chosen={date === day} today={today} receipts={now?.days?.[date] ?? 0} close={close} />}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="mt-2 flex min-h-11 items-center justify-between gap-3 pl-2">
        <p role="status" className="text-xs text-muted-foreground">
          {status}
        </p>
        {day !== today && (
          <Link href="/" onClick={close} className={buttonVariants({ variant: "secondary" })}>
            Go to today
          </Link>
        )}
      </div>
    </div>
  );
}

function Day({ date, chosen, today, receipts, close }: { date: string; chosen: boolean; today: string; receipts: number; close: () => void }) {
  const number = Number(date.slice(8));
  if (date > today) return <span className="text-faint">{number}</span>;
  const count = receipts === 0 ? "" : receipts === 1 ? ", 1 receipt" : `, ${receipts} receipts`;
  return (
    <Link
      href={linkTo(date, today)}
      // Not for all days of the month at once.
      prefetch={false}
      onClick={close}
      aria-label={`${date === today ? "Today, " : ""}${formatDayLabel(date)}${count}`}
      aria-current={chosen ? "date" : undefined}
      className={`relative mx-auto grid size-11 max-w-full place-items-center rounded-full transition-colors duration-[140ms] hover:bg-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring aria-[current=date]:bg-primary aria-[current=date]:text-primary-foreground motion-reduce:transition-none ${date === today && !chosen ? "ring-1 ring-faint ring-inset" : ""} ${receipts ? "font-medium" : "text-muted-foreground"}`}
    >
      {number}
      {receipts > 0 && <span aria-hidden className="absolute bottom-1.5 size-1 rounded-full bg-current" />}
    </Link>
  );
}
