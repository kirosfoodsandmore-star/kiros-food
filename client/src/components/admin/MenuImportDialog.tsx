// Round-trip Excel import for Menus: download the current menu workbook, edit item/option prices,
// names, descriptions or visibility in Excel, upload the same .xlsx file, preview the exact diff,
// then apply all changes in one atomic request.
import { AlertTriangle, Download, FileUp, X } from "lucide-react"
import { useRef, useState } from "react"
import { toast } from "sonner"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { useAuth } from "@/contexts/AuthContext"
import { MenuEndpoints } from "@/endpoints/admin.endpoints"
import { useMenuMutations } from "@/hooks/useAdminMenu"
import { useAdminCurrency } from "@/hooks/useFormatters"
import type { MenuImportPlan } from "@/lib/menuExcel"
import { unwrap } from "@/transport/http"

const MAX_FILE_BYTES = 5_000_000

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  onDownloadCurrent: () => Promise<void>
  downloading: boolean
}

export function MenuImportDialog({ open, onOpenChange, onDownloadCurrent, downloading }: Props) {
  const fmt = useAdminCurrency()
  const { can } = useAuth()
  const canPrice = can("menu.edit_prices")
  const { importMenu } = useMenuMutations()
  const fileRef = useRef<HTMLInputElement>(null)
  const [fileName, setFileName] = useState<string | null>(null)
  const [plan, setPlan] = useState<MenuImportPlan | null>(null)
  const [reading, setReading] = useState(false)

  const reset = () => {
    setFileName(null)
    setPlan(null)
  }

  const onFile = async (f: File | undefined) => {
    if (!f) return
    const ext = f.name.toLowerCase().split(".").pop() ?? ""
    if (ext === "xls") return toast.error("That's an old .xls file. In Excel choose File → Save As → Excel Workbook (.xlsx), then upload it again.")
    if (ext !== "xlsx" && ext !== "xlsm") return toast.error("Please choose an Excel workbook (.xlsx).")
    if (f.size > MAX_FILE_BYTES) return toast.error("That file is over 5 MB.")

    setReading(true)
    try {
      const [allMenus, allCategories, allItems, allGroups, excelMod, buffer] = await Promise.all([
        MenuEndpoints.menus().then(unwrap),
        MenuEndpoints.categories().then(unwrap),
        MenuEndpoints.items().then(unwrap),
        MenuEndpoints.groups().then(unwrap),
        import("@/lib/menuExcel"),
        f.arrayBuffer(),
      ])
      const result = await excelMod.parseMenuWorkbook(buffer, {
        fmt,
        menus: allMenus,
        categories: allCategories,
        items: allItems,
        groups: allGroups,
      })
      setFileName(f.name)
      setPlan(result)
    } catch {
      toast.error("Couldn't read that Excel file. Make sure it's an unlocked .xlsx workbook.")
    } finally {
      setReading(false)
    }
  }

  const priceRestricted = !canPrice && Boolean(plan?.changes.some((c) => c.priceChanged))
  const changeCount = (plan?.items.length ?? 0) + (plan?.options.length ?? 0)
  const canApply = Boolean(plan && plan.errors.length === 0 && changeCount > 0 && !priceRestricted)

  const apply = async () => {
    if (!plan || !canApply) return
    try {
      const res = await importMenu.mutateAsync({
        items: plan.items as unknown as Array<Record<string, unknown>>,
        options: plan.options as unknown as Array<Record<string, unknown>>,
      })
      const parts = [
        res.itemsUpdated ? `${res.itemsUpdated} item${res.itemsUpdated === 1 ? "" : "s"} updated` : null,
        res.itemsCreated ? `${res.itemsCreated} new item${res.itemsCreated === 1 ? "" : "s"} added` : null,
        res.optionsUpdated ? `${res.optionsUpdated} option${res.optionsUpdated === 1 ? "" : "s"} updated` : null,
      ].filter(Boolean)
      toast.success(`Menu updated: ${parts.join(", ")}`)
      reset()
      onOpenChange(false)
    } catch (err) {
      toast.error((err as Error).message)
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) reset()
        onOpenChange(next)
      }}
    >
      <DialogContent className="flex max-h-[88dvh] flex-col sm:max-w-3xl" data-cy="menu-import-dialog">
        <DialogHeader>
          <DialogTitle>Import menu Excel sheet</DialogTitle>
          <DialogDescription>Bulk-update product names, descriptions, prices, option prices, and visibility from your exported Excel sheet.</DialogDescription>
        </DialogHeader>

        <ol className="space-y-1 text-sm">
          <li><b>1.</b> Click <b>Download current sheet</b> to get your latest products and option prices.</li>
          <li><b>2.</b> Edit <b>Base price</b>, <b>Item</b>, <b>Description</b>, <b>Status</b>, or <b>Option price</b> in Excel (or add new rows under an existing Category), then save.</li>
          <li><b>3.</b> Upload the saved <code>.xlsx</code> file below to preview every change before applying.</li>
        </ol>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" loading={downloading} onClick={() => void onDownloadCurrent()} data-cy="menu-import-download">
            <Download /> Download current sheet
          </Button>
          <input
            ref={fileRef}
            type="file"
            accept=".xlsx,.xlsm,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            className="hidden"
            onChange={(e) => {
              void onFile(e.target.files?.[0])
              e.target.value = ""
            }}
            data-cy="menu-import-file"
          />
          <Button variant="default" loading={reading} onClick={() => fileRef.current?.click()} data-cy="menu-import-pick">
            <FileUp /> {fileName ? "Choose another file" : "Choose Excel file (.xlsx)"}
          </Button>
          {fileName ? (
            <span className="inline-flex items-center gap-1 rounded-md bg-muted px-2.5 py-1 text-xs font-medium">
              {fileName}
              <button type="button" onClick={reset} aria-label="Clear file" className="text-muted-foreground hover:text-foreground">
                <X className="size-3.5" />
              </button>
            </span>
          ) : null}
        </div>

        {plan ? (
          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto pr-1">
            <div className="flex flex-wrap gap-2 text-xs">
              <Badge variant={changeCount > 0 ? "success" : "neutral"}>{changeCount} change{changeCount === 1 ? "" : "s"} ready</Badge>
              {plan.unchangedCount > 0 ? <Badge variant="neutral">{plan.unchangedCount} unchanged</Badge> : null}
              {plan.errors.length > 0 ? <Badge variant="danger">{plan.errors.length} error{plan.errors.length === 1 ? "" : "s"}</Badge> : null}
            </div>

            {priceRestricted ? (
              <div className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">
                <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                <span>Your role cannot change prices. Revert price edits in the spreadsheet or ask an Owner/Manager to import it.</span>
              </div>
            ) : null}

            {plan.errors.length > 0 ? (
              <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm">
                <p className="font-medium text-destructive">Fix these rows in Excel before importing:</p>
                <ul className="mt-1.5 list-disc space-y-1 pl-5 text-xs text-destructive">
                  {plan.errors.slice(0, 20).map((e, idx) => (
                    <li key={`${e.sheet}-${e.row}-${idx}`}>
                      <b>{e.sheet}</b> row {e.row}: {e.message}
                    </li>
                  ))}
                  {plan.errors.length > 20 ? <li>…and {plan.errors.length - 20} more</li> : null}
                </ul>
              </div>
            ) : null}

            {plan.changes.length === 0 && plan.errors.length === 0 ? (
              <p className="rounded-lg border bg-muted/40 p-4 text-sm text-muted-foreground">No differences found between this spreadsheet and your current live menu.</p>
            ) : null}

            {plan.changes.length > 0 ? (
              <div className="overflow-hidden rounded-lg border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-28">Type</TableHead>
                      <TableHead>Product / Option</TableHead>
                      <TableHead>Changes</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {plan.changes.slice(0, 100).map((c, idx) => (
                      <TableRow key={`${c.kind}-${c.sheet}-${c.row}-${idx}`}>
                        <TableCell>
                          <Badge variant={c.kind === "item-create" ? "accent" : c.kind === "option-update" ? "outline" : "neutral"}>
                            {c.kind === "item-create" ? "New item" : c.kind === "option-update" ? "Option" : "Item"}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          <p className="font-medium">{c.label}</p>
                          <p className="text-xs text-muted-foreground">{c.context}</p>
                        </TableCell>
                        <TableCell className="text-xs">{c.diffs.join(" · ")}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
                {plan.changes.length > 100 ? <p className="border-t bg-muted/30 px-3 py-2 text-xs text-muted-foreground">Showing first 100 of {plan.changes.length} changes.</p> : null}
              </div>
            ) : null}
          </div>
        ) : null}

        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button variant="accent" disabled={!canApply} loading={importMenu.isPending} onClick={() => void apply()} data-cy="menu-import-apply">
            Apply {changeCount > 0 ? `${changeCount} change${changeCount === 1 ? "" : "s"}` : "changes"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
