import { DatePicker } from "@/components/ui/date-picker"

export function DateRangeFilter({ from, to, onChange }: { from: string; to: string; onChange: (next: { from: string; to: string }) => void }) {
  return (
    // Full width on phones (inputs share the row), fixed width from sm up.
    <div className="flex w-full items-center gap-2 sm:w-auto" data-cy="date-range">
      <DatePicker
        value={from}
        max={to || undefined}
        onChange={(v) => onChange({ from: v, to })}
        placeholder="From date"
        ariaLabel="From date"
        clearable
        className="min-w-0 flex-1 sm:w-[10.5rem] sm:flex-none"
        dataCy="date-from"
      />
      <span className="text-muted-foreground">–</span>
      <DatePicker
        value={to}
        min={from || undefined}
        onChange={(v) => onChange({ from, to: v })}
        placeholder="To date"
        ariaLabel="To date"
        clearable
        align="right"
        className="min-w-0 flex-1 sm:w-[10.5rem] sm:flex-none"
        dataCy="date-to"
      />
    </div>
  )
}
