"use client";
import { useState } from "react";
import { ptBR } from "react-day-picker/locale";
import { CalendarIcon, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

// The value is a plain calendar day ("2026-11-26"), with no time zone: the calendar only needs a
// Date object for that day in the browser's own zone, and gives one back the same way.
const toDate = (day: string) => { const [y, m, d] = day.split("-").map(Number); return new Date(y, m - 1, d); };
const toDay = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
/** "2026-11-26" → "26/11/2026" */
export const dayText = (day: string) => day.split("-").reverse().join("/");

/** Date field in Brazilian format (dd/mm/aaaa) with a calendar in Portuguese, weeks starting on Sunday. */
export function DatePicker({ id, value, onChange, min, placeholder = "dd/mm/aaaa", clearable, className }: {
  id?: string; value: string; onChange: (day: string) => void; min?: string; placeholder?: string; clearable?: boolean; className?: string;
}) {
  const [open, setOpen] = useState(false);
  const selected = value ? toDate(value) : undefined;
  return <div className={cn("relative", className)}>
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button id={id} type="button" variant="outline" className={cn("w-full justify-start bg-white font-normal tabular-nums", !value && "text-muted-foreground", clearable && value && "pr-9")}>
          <CalendarIcon className="text-muted-foreground"/> {value ? dayText(value) : placeholder}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="start">
        <Calendar mode="single" locale={ptBR} selected={selected} defaultMonth={selected ?? (min ? toDate(min) : undefined)}
          disabled={min ? { before: toDate(min) } : undefined} onSelect={date => { if (date) { onChange(toDay(date)); setOpen(false); } }}/>
      </PopoverContent>
    </Popover>
    {clearable && value && <button type="button" onClick={() => onChange("")} aria-label="Limpar data" className="absolute top-1/2 right-2 flex size-6 -translate-y-1/2 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground"><X className="size-3.5"/></button>}
  </div>;
}
