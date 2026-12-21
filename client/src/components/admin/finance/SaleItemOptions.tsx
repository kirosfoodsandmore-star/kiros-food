// Compact inline option picker for an offline sale item inside EntryDialog.
// Lets staff select sizes, proteins, dressings, fillings… and recalculates the line's unit price automatically.
import { Check, ChevronDown, SlidersHorizontal } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { formatMoney, type CurrencyFormat } from "@/lib/money"
import { ruleLabel } from "@/lib/optionRules"
import { cn } from "@/lib/utils"
import type { SaleItemOption, SaleMenuItem, SaleMenuOptionGroup } from "@/types/finance.types"

export type SelectedOptionsMap = Record<string, string[]>

/** Flatten selected option IDs in the menu item's group/option order. */
export function selectedIdsFromMap(item: SaleMenuItem | undefined, selected: SelectedOptionsMap): string[] {
  if (!item) return Object.values(selected).flat()
  const out: string[] = []
  for (const g of item.optionGroups) {
    const picked = new Set(selected[g.id] ?? [])
    for (const o of g.options) if (picked.has(o.id)) out.push(o.id)
  }
  return out
}

/** Base price + sum of selected option deltas (kobo). */
export function computeItemPrice(item: SaleMenuItem, selected: SelectedOptionsMap): number {
  let total = item.price
  for (const g of item.optionGroups) {
    const picked = new Set(selected[g.id] ?? [])
    for (const o of g.options) if (picked.has(o.id)) total += o.priceDelta
  }
  return Math.max(0, total)
}

/** First required option group that still needs more selections, or null when satisfied. */
export function firstMissingGroup(item: SaleMenuItem, selected: SelectedOptionsMap): SaleMenuOptionGroup | null {
  for (const g of item.optionGroups) {
    if (!g.required || g.options.length === 0) continue
    const count = (selected[g.id] ?? []).filter((id) => g.options.some((o) => o.id === id)).length
    if (count < g.minSelect) return g
  }
  return null
}

/** Reconstruct groupId -> optionId[] when editing an existing sale entry. */
export function mapFromSavedOptions(options: SaleItemOption[] | undefined): SelectedOptionsMap {
  const map: SelectedOptionsMap = {}
  for (const o of options ?? []) {
    map[o.groupId] = [...(map[o.groupId] ?? []), o.optionId]
  }
  return map
}

export function SaleItemOptions({
  item,
  selected,
  expanded,
  onToggleExpanded,
  onChange,
  fmt,
  showError,
}: {
  item: SaleMenuItem
  selected: SelectedOptionsMap
  expanded: boolean
  onToggleExpanded: () => void
  onChange: (next: SelectedOptionsMap) => void
  fmt: CurrencyFormat
  showError?: boolean
}) {
  const groups = item.optionGroups
  if (groups.length === 0) return null

  // Single option-priced group (e.g. Chia pudding sizes, Granola sizes, Grilled Protein): show full price instead of +₦.
  const asFullPrice = item.price === 0 && groups.length === 1
  const missing = firstMissingGroup(item, selected)

  const chosenNames: string[] = []
  for (const g of groups) {
    const picked = new Set(selected[g.id] ?? [])
    for (const o of g.options) if (picked.has(o.id)) chosenNames.push(o.name)
  }

  const toggleOption = (g: SaleMenuOptionGroup, optionId: string) => {
    const current = selected[g.id] ?? []
    const isSelected = current.includes(optionId)
    let nextIds: string[]
    if (g.maxSelect === 1) {
      if (isSelected) nextIds = g.required ? current : []
      else nextIds = [optionId]
    } else if (isSelected) {
      nextIds = current.filter((id) => id !== optionId)
    } else {
      if (current.length >= g.maxSelect) return
      nextIds = [...current, optionId]
    }
    onChange({ ...selected, [g.id]: nextIds })
  }

  const formatDelta = (delta: number) => {
    if (delta === 0) return ""
    if (delta < 0) return `−${formatMoney(Math.abs(delta), fmt)}`
    return `${asFullPrice ? "" : "+"}${formatMoney(delta, fmt)}`
  }

  return (
    <div className={cn("rounded-md border bg-muted/25", showError && missing ? "border-destructive" : "border-border/80")} data-cy="sale-item-options">
      <button
        type="button"
        onClick={onToggleExpanded}
        aria-expanded={expanded}
        className="flex w-full items-center justify-between gap-2 px-2.5 py-1.5 text-left text-xs transition-colors hover:bg-muted/50"
        data-cy="sale-item-options-toggle"
      >
        <span className="flex min-w-0 items-center gap-1.5">
          <SlidersHorizontal className="size-3.5 shrink-0 text-muted-foreground" />
          {chosenNames.length > 0 ? (
            <span className="truncate font-medium text-foreground">{chosenNames.join(" · ")}</span>
          ) : missing ? (
            <span className={cn("truncate font-medium", showError ? "text-destructive" : "text-warning")}>
              Select {missing.name.toLowerCase()}
              {groups.length > 1 ? " & options" : ""}
            </span>
          ) : (
            <span className="truncate text-muted-foreground">
              Add options ({groups.map((g) => g.name).join(", ")})
            </span>
          )}
        </span>
        <span className="flex shrink-0 items-center gap-1 font-medium text-primary">
          {expanded ? "Done" : chosenNames.length > 0 ? "Edit" : "Choose"}
          <ChevronDown className={cn("size-3.5 transition-transform", expanded && "rotate-180")} />
        </span>
      </button>

      {expanded ? (
        <div className="space-y-2.5 border-t border-border/70 px-2.5 py-2.5">
          {groups.map((g) => {
            const current = (selected[g.id] ?? []).filter((id) => g.options.some((o) => o.id === id))
            const count = current.length
            const satisfied = count >= g.minSelect && count <= g.maxSelect
            return (
              <div key={g.id} className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs font-semibold text-foreground">{g.name}</span>
                    <Badge variant={g.required ? (satisfied ? "success" : showError ? "destructive" : "warning") : "neutral"} className="px-1.5 py-0 text-[10px]">
                      {g.required ? "Required" : "Optional"}
                    </Badge>
                    <span className="text-[11px] text-muted-foreground">{ruleLabel(g)}</span>
                  </div>
                  <span className="text-[11px] tabular-nums text-muted-foreground">
                    {count}/{g.maxSelect}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {g.options.map((o) => {
                    const checked = current.includes(o.id)
                    const blocked = !checked && g.maxSelect > 1 && count >= g.maxSelect
                    const priceText = formatDelta(o.priceDelta)
                    return (
                      <button
                        key={o.id}
                        type="button"
                        disabled={blocked}
                        onClick={() => toggleOption(g, o.id)}
                        aria-pressed={checked}
                        className={cn(
                          "inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs transition-colors",
                          checked
                            ? "border-primary bg-primary/10 font-medium text-primary"
                            : "border-border bg-card text-foreground hover:bg-muted",
                          blocked && "cursor-not-allowed opacity-45"
                        )}
                        data-cy={`sale-option-${o.id}`}
                      >
                        {checked ? <Check className="size-3 shrink-0" /> : null}
                        <span>{o.name}</span>
                        {priceText ? <span className={cn("tabular-nums", checked ? "text-primary/80" : "text-muted-foreground")}>{priceText}</span> : null}
                      </button>
                    )
                  })}
                </div>
              </div>
            )
          })}
        </div>
      ) : null}
    </div>
  )
}
