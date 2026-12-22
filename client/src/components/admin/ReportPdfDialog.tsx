// Branded executive PDF report generator dialog: Daily, Weekly, Monthly or Custom range, with branch scope,
// optional financial P&L & expense summary, live preview in a new tab, and direct download.
import {
  addDays,
  differenceInCalendarDays,
  endOfMonth,
  endOfWeek,
  format,
  parseISO,
  startOfMonth,
  startOfWeek,
  subDays,
  subMonths,
  subWeeks,
} from "date-fns"
import { CalendarDays, Eye, FileDown, FileText } from "lucide-react"
import { useEffect, useMemo, useState } from "react"
import { toast } from "sonner"
import { BranchSelect } from "@/components/admin/BranchSelect"
import { Button } from "@/components/ui/button"
import { DatePicker } from "@/components/ui/date-picker"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Field } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { useAuth } from "@/contexts/AuthContext"
import { ReportEndpoints } from "@/endpoints/admin.endpoints"
import { cn } from "@/lib/utils"

export type ReportPeriod = "daily" | "weekly" | "monthly" | "custom"

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]
const iso = (d: Date) => format(d, "yyyy-MM-dd")

function clampToToday(ymd: string, todayYmd: string): string {
  return ymd > todayYmd ? todayYmd : ymd
}

export function ReportPdfDialog({
  open,
  onOpenChange,
  defaultPeriod = "daily",
  defaultBranchId = "",
  defaultIncludeFinance = true,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  defaultPeriod?: ReportPeriod
  defaultBranchId?: string
  defaultIncludeFinance?: boolean
}) {
  const { can, session } = useAuth()
  const canFinance = can("finance.view")
  const today = useMemo(() => new Date(), [])
  const todayYmd = useMemo(() => iso(today), [today])

  const [period, setPeriod] = useState<ReportPeriod>(defaultPeriod)
  const [branchId, setBranchId] = useState(defaultBranchId)
  const [includeFinance, setIncludeFinance] = useState(defaultIncludeFinance && canFinance)
  const [note, setNote] = useState("")

  // Daily state
  const [day, setDay] = useState(todayYmd)
  // Weekly state
  const [weekMode, setWeekMode] = useState<"this_week" | "last_week" | "last_7" | "pick">("this_week")
  const [weekAnchor, setWeekAnchor] = useState(todayYmd)
  // Monthly state
  const [monthIdx, setMonthIdx] = useState(today.getMonth())
  const [monthYear, setMonthYear] = useState(today.getFullYear())
  // Custom state
  const [customFrom, setCustomFrom] = useState(iso(subDays(today, 29)))
  const [customTo, setCustomTo] = useState(todayYmd)

  const [busy, setBusy] = useState<"download" | "preview" | null>(null)

  useEffect(() => {
    if (open) {
      setPeriod(defaultPeriod)
      setBranchId(defaultBranchId)
      setIncludeFinance(defaultIncludeFinance && canFinance)
    }
  }, [open, defaultPeriod, defaultBranchId, defaultIncludeFinance, canFinance])

  const range = useMemo<{ from: string; to: string }>(() => {
    if (period === "daily") {
      const d = day || todayYmd
      return { from: d, to: d }
    }
    if (period === "weekly") {
      if (weekMode === "last_7") return { from: iso(subDays(today, 6)), to: todayYmd }
      if (weekMode === "last_week") {
        const ref = subWeeks(today, 1)
        return {
          from: iso(startOfWeek(ref, { weekStartsOn: 1 })),
          to: iso(endOfWeek(ref, { weekStartsOn: 1 })),
        }
      }
      if (weekMode === "this_week") {
        return {
          from: iso(startOfWeek(today, { weekStartsOn: 1 })),
          to: todayYmd,
        }
      }
      const anchor = parseISO(weekAnchor || todayYmd)
      const start = iso(startOfWeek(anchor, { weekStartsOn: 1 }))
      const end = clampToToday(iso(endOfWeek(anchor, { weekStartsOn: 1 })), todayYmd)
      return { from: start, to: end < start ? start : end }
    }
    if (period === "monthly") {
      const first = new Date(monthYear, monthIdx, 1)
      const start = iso(startOfMonth(first))
      const end = clampToToday(iso(endOfMonth(first)), todayYmd)
      return { from: start, to: end < start ? start : end }
    }
    const f = customFrom || todayYmd
    const t = customTo || f
    return f <= t ? { from: f, to: t } : { from: t, to: f }
  }, [period, day, weekMode, weekAnchor, monthIdx, monthYear, customFrom, customTo, today, todayYmd])

  const dayCount = useMemo(() => {
    if (!range.from || !range.to) return 0
    return differenceInCalendarDays(parseISO(range.to), parseISO(range.from)) + 1
  }, [range])

  const years = useMemo(() => {
    const y = today.getFullYear()
    return Array.from({ length: 8 }, (_, i) => y - i)
  }, [today])

  const rangeSummary = useMemo(() => {
    if (!range.from || !range.to) return ""
    if (range.from === range.to) return format(parseISO(range.from), "EEEE, d MMMM yyyy")
    return `${format(parseISO(range.from), "d MMM yyyy")} – ${format(parseISO(range.to), "d MMM yyyy")} (${dayCount} days)`
  }, [range, dayCount])

  const filename = useMemo(() => {
    const slug = (session?.restaurant.slug ?? "report").replace(/[^a-z0-9-]+/gi, "-")
    const datePart =
      range.from === range.to
        ? range.from
        : period === "monthly" && range.from.slice(0, 7) === range.to.slice(0, 7)
          ? range.from.slice(0, 7)
          : `${range.from}-to-${range.to}`
    return `${slug}-${period}-report-${datePart}.pdf`
  }, [session?.restaurant.slug, period, range])

  const run = async (mode: "download" | "preview") => {
    if (!range.from || !range.to) return toast.error("Choose a valid date range")
    if (range.from > todayYmd) return toast.error("Cannot generate a report for a future date")
    setBusy(mode)
    const params: Record<string, unknown> = {
      period,
      from: range.from,
      to: range.to,
      ...(branchId ? { branchId } : {}),
      includeFinance: canFinance ? includeFinance : false,
      ...(note.trim() ? { note: note.trim() } : {}),
    }
    try {
      if (mode === "preview") {
        await ReportEndpoints.previewPdf(params, filename)
      } else {
        await ReportEndpoints.downloadPdf(params, filename)
        toast.success("PDF report downloaded")
      }
    } catch (err) {
      toast.error(err instanceof Error && err.message ? err.message : "Could not generate the PDF report")
    } finally {
      setBusy(null)
    }
  }

  const yesterdayYmd = iso(addDays(today, -1))
  const lastMonthDate = subMonths(today, 1)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg" data-cy="report-pdf-dialog">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FileText className="size-5 text-primary" />
            Generate PDF Report
          </DialogTitle>
          <DialogDescription>
            Create a branded report with your logo, sales charts, payment reconciliation, top products{canFinance ? ", and profit summary" : ""}.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {/* Cadence selector */}
          <div>
            <p className="mb-1.5 text-sm font-medium">Report type</p>
            <Tabs value={period} onValueChange={(v) => setPeriod(v as ReportPeriod)}>
              <TabsList className="grid w-full grid-cols-4">
                <TabsTrigger value="daily" data-cy="pdf-period-daily">Daily</TabsTrigger>
                <TabsTrigger value="weekly" data-cy="pdf-period-weekly">Weekly</TabsTrigger>
                <TabsTrigger value="monthly" data-cy="pdf-period-monthly">Monthly</TabsTrigger>
                <TabsTrigger value="custom" data-cy="pdf-period-custom">Custom</TabsTrigger>
              </TabsList>
            </Tabs>
          </div>

          {/* Period-specific controls */}
          {period === "daily" ? (
            <div className="space-y-2">
              <div className="flex flex-wrap gap-1.5">
                <QuickChip active={day === todayYmd} onClick={() => setDay(todayYmd)}>Today</QuickChip>
                <QuickChip active={day === yesterdayYmd} onClick={() => setDay(yesterdayYmd)}>Yesterday</QuickChip>
              </div>
              <Field label="Report date">
                <DatePicker value={day} max={todayYmd} onChange={setDay} ariaLabel="Report date" dataCy="pdf-day" />
              </Field>
            </div>
          ) : period === "weekly" ? (
            <div className="space-y-2">
              <div className="flex flex-wrap gap-1.5">
                <QuickChip active={weekMode === "this_week"} onClick={() => setWeekMode("this_week")}>This week</QuickChip>
                <QuickChip active={weekMode === "last_week"} onClick={() => setWeekMode("last_week")}>Last week</QuickChip>
                <QuickChip active={weekMode === "last_7"} onClick={() => setWeekMode("last_7")}>Last 7 days</QuickChip>
                <QuickChip active={weekMode === "pick"} onClick={() => setWeekMode("pick")}>Pick a week</QuickChip>
              </div>
              {weekMode === "pick" ? (
                <Field label="Any date in that week" hint="Automatically covers Monday to Sunday of that week.">
                  <DatePicker value={weekAnchor} max={todayYmd} onChange={setWeekAnchor} ariaLabel="Week date" dataCy="pdf-week-date" />
                </Field>
              ) : null}
            </div>
          ) : period === "monthly" ? (
            <div className="space-y-2">
              <div className="flex flex-wrap gap-1.5">
                <QuickChip
                  active={monthIdx === today.getMonth() && monthYear === today.getFullYear()}
                  onClick={() => {
                    setMonthIdx(today.getMonth())
                    setMonthYear(today.getFullYear())
                  }}
                >
                  This month
                </QuickChip>
                <QuickChip
                  active={monthIdx === lastMonthDate.getMonth() && monthYear === lastMonthDate.getFullYear()}
                  onClick={() => {
                    setMonthIdx(lastMonthDate.getMonth())
                    setMonthYear(lastMonthDate.getFullYear())
                  }}
                >
                  Last month
                </QuickChip>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Field label="Month">
                  <Select value={String(monthIdx)} onValueChange={(v) => setMonthIdx(Number(v))}>
                    <SelectTrigger data-cy="pdf-month"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {MONTHS.map((m, idx) => (
                        <SelectItem
                          key={m}
                          value={String(idx)}
                          disabled={monthYear === today.getFullYear() && idx > today.getMonth()}
                        >
                          {m}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
                <Field label="Year">
                  <Select
                    value={String(monthYear)}
                    onValueChange={(v) => {
                      const yr = Number(v)
                      setMonthYear(yr)
                      if (yr === today.getFullYear() && monthIdx > today.getMonth()) setMonthIdx(today.getMonth())
                    }}
                  >
                    <SelectTrigger data-cy="pdf-year"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {years.map((y) => <SelectItem key={y} value={String(y)}>{y}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </Field>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <Field label="From">
                <DatePicker value={customFrom} max={customTo || todayYmd} onChange={setCustomFrom} ariaLabel="From date" dataCy="pdf-from" />
              </Field>
              <Field label="To">
                <DatePicker value={customTo} min={customFrom || undefined} max={todayYmd} onChange={setCustomTo} align="right" ariaLabel="To date" dataCy="pdf-to" />
              </Field>
            </div>
          )}

          {/* Live period summary banner */}
          <div className="flex items-start gap-2.5 rounded-lg border border-primary/20 bg-primary/5 px-3 py-2.5 text-xs">
            <CalendarDays className="mt-0.5 size-4 shrink-0 text-primary" />
            <div className="min-w-0">
              <p className="font-semibold text-foreground">{rangeSummary}</p>
              <p className="mt-0.5 text-muted-foreground">
                Includes logo header, KPI comparison, {period === "daily" ? "hourly activity, payment reconciliation & sign-off" : "revenue trend chart, payment reconciliation, top products & daily breakdown"}
                {canFinance && includeFinance ? ", plus profit & expenses." : "."}
              </p>
            </div>
          </div>

          <Field label="Branch">
            <BranchSelect value={branchId} onChange={setBranchId} allowAll className="w-full" />
          </Field>

          {canFinance ? (
            <label className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2.5">
              <div>
                <span className="block text-sm font-medium">Include profit & expense summary</span>
                <span className="block text-xs text-muted-foreground">Adds P&L statement, margins, cash position & top expense categories.</span>
              </div>
              <Switch checked={includeFinance} onCheckedChange={setIncludeFinance} data-cy="pdf-include-finance" />
            </label>
          ) : null}

          <Field label="Header note (optional)" hint="Printed at the top of the report, e.g. shift name or prepared-for note.">
            <Input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={140}
              placeholder={period === "daily" ? "e.g. Evening shift closeout" : "e.g. Management review"}
              data-cy="pdf-note"
            />
          </Field>
        </div>

        <DialogFooter className="gap-2 sm:justify-between">
          <Button type="button" variant="ghost" onClick={() => onOpenChange(false)} disabled={busy !== null}>
            Cancel
          </Button>
          <div className="flex flex-col-reverse gap-2 sm:flex-row">
            <Button type="button" variant="outline" loading={busy === "preview"} disabled={busy !== null} onClick={() => void run("preview")} data-cy="pdf-preview">
              <Eye /> Preview
            </Button>
            <Button type="button" loading={busy === "download"} disabled={busy !== null} onClick={() => void run("download")} data-cy="pdf-download">
              <FileDown /> Download PDF
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function QuickChip({ active, onClick, children }: { active: boolean; onClick: () => void; children: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "rounded-full border px-3 py-1 text-xs font-medium transition-colors",
        active ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-foreground hover:bg-muted"
      )}
    >
      {children}
    </button>
  )
}
