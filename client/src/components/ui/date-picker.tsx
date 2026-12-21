// Custom calendar date picker built on date-fns. Replaces native <input type="date">, whose browser popup can be
// blocked or unclickable inside modal dialogs and varies inconsistently across OS/browsers.
// Value and min/max use ISO date strings ("yyyy-MM-dd") or "" when empty.
import {
  addMonths,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isSameDay,
  isSameMonth,
  isValid,
  parseISO,
  setMonth,
  setYear,
  startOfMonth,
  startOfWeek,
  subMonths,
} from "date-fns"
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight, X } from "lucide-react"
import { useEffect, useMemo, useRef, useState } from "react"
import { cn } from "@/lib/utils"

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]
const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"]

function parseYmd(ymd: string | undefined): Date | null {
  if (!ymd) return null
  const d = parseISO(ymd)
  return isValid(d) ? d : null
}

export interface DatePickerProps {
  value: string
  onChange: (value: string) => void
  min?: string
  max?: string
  placeholder?: string
  clearable?: boolean
  disabled?: boolean
  align?: "left" | "right"
  className?: string
  ariaLabel?: string
  dataCy?: string
}

export function DatePicker({
  value,
  onChange,
  min,
  max,
  placeholder = "Select date",
  clearable = false,
  disabled = false,
  align = "left",
  className,
  ariaLabel,
  dataCy,
}: DatePickerProps) {
  const [open, setOpen] = useState(false)
  const selected = useMemo(() => parseYmd(value), [value])
  const today = useMemo(() => new Date(), [])
  const todayYmd = format(today, "yyyy-MM-dd")

  const [viewMonth, setViewMonth] = useState<Date>(() => startOfMonth(selected ?? parseYmd(max) ?? today))
  const rootRef = useRef<HTMLDivElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)

  const openPicker = () => {
    if (disabled) return
    setViewMonth(startOfMonth(selected ?? (max && todayYmd > max ? parseYmd(max) ?? today : today)))
    setOpen((o) => !o)
  }

  // Close on outside click or Escape (without closing an enclosing Dialog).
  useEffect(() => {
    if (!open) return
    const onPointerDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false)
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation()
        setOpen(false)
      }
    }
    document.addEventListener("pointerdown", onPointerDown, true)
    document.addEventListener("keydown", onKeyDown, true)
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true)
      document.removeEventListener("keydown", onKeyDown, true)
    }
  }, [open])

  // Ensure the calendar is scrolled into view inside scrolling containers (like DialogContent).
  useEffect(() => {
    if (open) {
      requestAnimationFrame(() => panelRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }))
    }
  }, [open])

  const days = useMemo(() => {
    const start = startOfWeek(startOfMonth(viewMonth), { weekStartsOn: 0 })
    const end = endOfWeek(endOfMonth(viewMonth), { weekStartsOn: 0 })
    return eachDayOfInterval({ start, end })
  }, [viewMonth])

  const isDisabled = (ymd: string) => Boolean((min && ymd < min) || (max && ymd > max))
  const todayDisabled = isDisabled(todayYmd)

  const currentYear = viewMonth.getFullYear()
  const maxYear = Math.max(parseYmd(max)?.getFullYear() ?? today.getFullYear() + 5, currentYear)
  const minYear = Math.min(parseYmd(min)?.getFullYear() ?? today.getFullYear() - 10, currentYear)
  const years = useMemo(() => {
    const list: number[] = []
    for (let y = maxYear; y >= minYear; y--) list.push(y)
    return list
  }, [minYear, maxYear])

  const prevMonthDisabled = Boolean(min && format(endOfMonth(subMonths(viewMonth, 1)), "yyyy-MM-dd") < min)
  const nextMonthDisabled = Boolean(max && format(startOfMonth(addMonths(viewMonth, 1)), "yyyy-MM-dd") > max)

  const pick = (ymd: string) => {
    if (isDisabled(ymd)) return
    onChange(ymd)
    setOpen(false)
  }

  return (
    <div ref={rootRef} className={cn("relative", className)}>
      <div className="relative flex items-center">
        <button
          type="button"
          disabled={disabled}
          onClick={openPicker}
          aria-label={ariaLabel}
          aria-expanded={open}
          aria-haspopup="dialog"
          data-cy={dataCy}
          className={cn(
            "flex h-10 w-full items-center justify-between gap-2 rounded-md border border-input bg-background px-3 py-2 text-left text-sm ring-offset-background transition-colors",
            "hover:bg-muted/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
            "disabled:cursor-not-allowed disabled:opacity-50",
            open && "ring-2 ring-ring ring-offset-2",
            clearable && value && "pr-8"
          )}
        >
          <span className={cn("truncate tabular-nums", !selected && "text-muted-foreground")}>
            {selected ? format(selected, "d MMM yyyy") : placeholder}
          </span>
          <CalendarIcon className="size-4 shrink-0 text-muted-foreground" />
        </button>
        {clearable && value && !disabled ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              onChange("")
              setOpen(false)
            }}
            aria-label="Clear date"
            className="absolute right-8 rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X className="size-3.5" />
          </button>
        ) : null}
      </div>

      {open ? (
        <div
          ref={panelRef}
          role="dialog"
          aria-label={ariaLabel ? `${ariaLabel} calendar` : "Choose date"}
          className={cn(
            "absolute top-full z-50 mt-1.5 w-[17.5rem] rounded-xl border border-border bg-card p-3 text-card-foreground shadow-lg",
            align === "right" ? "right-0" : "left-0"
          )}
          data-cy={dataCy ? `${dataCy}-calendar` : undefined}
        >
          <div className="mb-2.5 flex items-center justify-between gap-1">
            <button
              type="button"
              disabled={prevMonthDisabled}
              onClick={() => setViewMonth((m) => subMonths(m, 1))}
              aria-label="Previous month"
              className="flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-35"
            >
              <ChevronLeft className="size-4" />
            </button>
            <div className="flex items-center gap-1">
              <select
                aria-label="Month"
                value={viewMonth.getMonth()}
                onChange={(e) => setViewMonth((m) => setMonth(m, Number(e.target.value)))}
                className="h-7 rounded-md border border-transparent bg-transparent px-1 text-xs font-semibold text-foreground hover:bg-muted focus:border-input focus:outline-none"
              >
                {MONTHS.map((label, idx) => (
                  <option key={label} value={idx}>
                    {label}
                  </option>
                ))}
              </select>
              <select
                aria-label="Year"
                value={currentYear}
                onChange={(e) => setViewMonth((m) => setYear(m, Number(e.target.value)))}
                className="h-7 rounded-md border border-transparent bg-transparent px-1 text-xs font-semibold tabular-nums text-foreground hover:bg-muted focus:border-input focus:outline-none"
              >
                {years.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              disabled={nextMonthDisabled}
              onClick={() => setViewMonth((m) => addMonths(m, 1))}
              aria-label="Next month"
              className="flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-35"
            >
              <ChevronRight className="size-4" />
            </button>
          </div>

          <div className="mb-1 grid grid-cols-7 text-center">
            {WEEKDAYS.map((w) => (
              <span key={w} className="py-1 text-[11px] font-medium text-muted-foreground">
                {w}
              </span>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-0.5">
            {days.map((day) => {
              const ymd = format(day, "yyyy-MM-dd")
              const inMonth = isSameMonth(day, viewMonth)
              const isSelected = Boolean(selected && isSameDay(day, selected))
              const isToday = ymd === todayYmd
              const dayDisabled = isDisabled(ymd)
              return (
                <button
                  key={ymd}
                  type="button"
                  disabled={dayDisabled}
                  onClick={() => pick(ymd)}
                  aria-pressed={isSelected}
                  className={cn(
                    "flex h-8 w-full items-center justify-center rounded-md text-xs tabular-nums transition-colors",
                    isSelected
                      ? "bg-primary font-semibold text-primary-foreground"
                      : isToday
                        ? "ring-1 ring-inset ring-primary/50 font-semibold text-foreground hover:bg-muted"
                        : inMonth
                          ? "text-foreground hover:bg-muted"
                          : "text-muted-foreground/50 hover:bg-muted/60",
                    dayDisabled && "cursor-not-allowed opacity-30 hover:bg-transparent"
                  )}
                >
                  {day.getDate()}
                </button>
              )
            })}
          </div>

          <div className="mt-2.5 flex items-center justify-between border-t border-border pt-2 text-xs">
            <button
              type="button"
              disabled={todayDisabled}
              onClick={() => pick(todayYmd)}
              className="font-medium text-primary hover:underline disabled:pointer-events-none disabled:opacity-40"
            >
              Today
            </button>
            {clearable && value ? (
              <button
                type="button"
                onClick={() => {
                  onChange("")
                  setOpen(false)
                }}
                className="text-muted-foreground hover:text-foreground hover:underline"
              >
                Clear
              </button>
            ) : (
              <button type="button" onClick={() => setOpen(false)} className="text-muted-foreground hover:text-foreground">
                Close
              </button>
            )}
          </div>
        </div>
      ) : null}
    </div>
  )
}
