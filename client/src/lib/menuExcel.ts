// Excel (.xlsx) export & round-trip import of all menu items, prices and option variants.
// ExcelJS is loaded lazily only when an admin downloads or imports a spreadsheet.
import type { CellValue, Worksheet } from "exceljs"
import type { CurrencyFormat } from "@/lib/money"
import { ruleLabel } from "@/lib/optionRules"
import type { Category, Item, Menu, OptionGroup } from "@/types/admin.types"

const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
const BRAND = "FF1F6F5C"
export const ITEMS_SHEET = "Items & Prices"
export const VARIANTS_SHEET = "Options & Variants"

export interface MenuImportItemPayload {
  id?: string
  categoryId?: string
  name: string
  description: string | null
  basePrice: number
  isActive: boolean
  isFeatured: boolean
}

export interface MenuImportOptionPayload {
  groupId: string
  optionId: string
  name: string
  priceDelta: number
  isActive: boolean
}

export interface MenuImportChange {
  kind: "item-update" | "item-create" | "option-update"
  sheet: string
  row: number
  label: string
  context: string
  diffs: string[]
  priceChanged: boolean
}

export interface MenuImportError {
  sheet: string
  row: number
  message: string
}

export interface MenuImportPlan {
  items: MenuImportItemPayload[]
  options: MenuImportOptionPayload[]
  changes: MenuImportChange[]
  errors: MenuImportError[]
  unchangedCount: number
}

async function excel() {
  const mod = await import("exceljs")
  return (mod as unknown as { default?: typeof mod }).default ?? mod
}

function styleHeader(ws: Worksheet, visibleColumns: number) {
  const row = ws.getRow(1)
  row.height = 24
  for (let col = 1; col <= visibleColumns; col++) {
    const c = row.getCell(col)
    c.font = { bold: true, color: { argb: "FFFFFFFF" } }
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: BRAND } }
    c.alignment = { vertical: "middle" }
  }
  ws.views = [{ state: "frozen", ySplit: 1 }]
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: visibleColumns } }
}

function toMajorNumber(minor: number): number {
  return Math.round(minor) / 100
}

function formatMoneyText(minor: number, fmt: CurrencyFormat): string {
  const major = Math.abs(minor) / 100
  const formatted = major.toLocaleString("en-NG", { minimumFractionDigits: fmt.currencyDecimals, maximumFractionDigits: fmt.currencyDecimals })
  return `${minor < 0 ? "-" : ""}${fmt.currencySymbol}${formatted}`
}

/** Starting price: base + cheapest minSelect active options of every required group (mirrors storefront fromPrice). */
function startingPriceMinor(item: Item, groups: OptionGroup[]): number {
  let fromPrice = item.basePrice
  for (const g of groups) {
    const active = g.options.filter((o) => o.isActive)
    if (g.minSelect > 0 && active.length > 0) {
      const cheapest = active
        .map((o) => Math.max(0, o.priceDelta))
        .sort((a, b) => a - b)
        .slice(0, g.minSelect)
      fromPrice += cheapest.reduce((sum, p) => sum + p, 0)
    }
  }
  if (fromPrice === 0 && groups.length === 1) {
    const positive = groups[0].options.filter((o) => o.isActive && o.priceDelta > 0).map((o) => o.priceDelta)
    if (positive.length > 0) fromPrice = Math.min(...positive)
  }
  return fromPrice
}

function optionSummaryText(groups: OptionGroup[], basePrice: number, fmt: CurrencyFormat): string {
  return groups
    .map((g) => {
      const opts = g.options
        .filter((o) => o.isActive)
        .map((o) => {
          if (o.priceDelta === 0) return o.name
          const prefix = basePrice === 0 && g.minSelect > 0 && g.maxSelect === 1 ? "" : o.priceDelta > 0 ? "+" : ""
          return `${o.name} (${prefix}${formatMoneyText(o.priceDelta, fmt)})`
        })
      return opts.length > 0 ? `${g.name}: ${opts.join(", ")}` : g.name
    })
    .join(" | ")
}

export async function buildMenuPricesWorkbook(input: {
  restaurantName: string
  fmt: CurrencyFormat
  menus: Menu[]
  categories: Category[]
  items: Item[]
  groups: OptionGroup[]
}): Promise<Blob> {
  const ExcelJS = await excel()
  const wb = new ExcelJS.Workbook()
  wb.creator = input.restaurantName || "Kiros"
  wb.created = new Date()

  const menuById = new Map(input.menus.map((m, idx) => [m.id, { menu: m, order: idx }]))
  const catById = new Map(input.categories.map((c, idx) => [c.id, { category: c, order: c.sortOrder ?? idx }]))
  const groupById = new Map(input.groups.map((g) => [g.id, g]))

  const sortedItems = [...input.items].sort((a, b) => {
    const ma = menuById.get(a.menuId)?.order ?? 9999
    const mb = menuById.get(b.menuId)?.order ?? 9999
    if (ma !== mb) return ma - mb
    const ca = catById.get(a.categoryId)?.order ?? 9999
    const cb = catById.get(b.categoryId)?.order ?? 9999
    if (ca !== cb) return ca - cb
    if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder
    return a.name.localeCompare(b.name)
  })

  const moneyFmt = input.fmt.currencyDecimals > 0 ? "#,##0.00" : "#,##0"
  const sym = input.fmt.currencySymbol

  // Sheet 1: All products/items and their prices (hidden Item ID column keeps renames matched on re-import)
  const itemsSheet = wb.addWorksheet(ITEMS_SHEET, { properties: { tabColor: { argb: BRAND } } })
  itemsSheet.columns = [
    { header: "Menu", key: "menu", width: 22 },
    { header: "Category", key: "category", width: 24 },
    { header: "Item", key: "item", width: 28 },
    { header: "Description", key: "description", width: 42 },
    { header: `Base price (${sym})`, key: "basePrice", width: 16 },
    { header: `Starting price (${sym})`, key: "fromPrice", width: 18 },
    { header: "Options / Variants", key: "options", width: 48 },
    { header: "Status", key: "status", width: 11 },
    { header: "Featured", key: "featured", width: 11 },
    { header: "Item ID", key: "itemId", width: 38, hidden: true },
  ]
  itemsSheet.getColumn("basePrice").numFmt = moneyFmt
  itemsSheet.getColumn("fromPrice").numFmt = moneyFmt
  itemsSheet.getCell(1, 5).note = "Edit this column to change the item's base price (0 for items priced purely by size/options)."
  itemsSheet.getCell(1, 6).note = "Read-only preview: calculated from Base price + required options. Edit Base price or the Options & Variants sheet instead."
  itemsSheet.getCell(1, 8).note = "Active or Hidden."
  itemsSheet.getCell(1, 9).note = "Yes or No."
  styleHeader(itemsSheet, 9)

  // Sheet 2: Detailed breakdown of every option/size and its price
  const variantsSheet = wb.addWorksheet(VARIANTS_SHEET, { properties: { tabColor: { argb: BRAND } } })
  variantsSheet.columns = [
    { header: "Menu", key: "menu", width: 22 },
    { header: "Category", key: "category", width: 24 },
    { header: "Item", key: "item", width: 28 },
    { header: "Option group", key: "group", width: 24 },
    { header: "Required", key: "required", width: 11 },
    { header: "Selection rule", key: "rule", width: 18 },
    { header: "Option", key: "option", width: 26 },
    { header: `Option price (${sym})`, key: "optionPrice", width: 17 },
    { header: `Total with base (${sym})`, key: "totalWithBase", width: 19 },
    { header: "Status", key: "status", width: 11 },
    { header: "Group ID", key: "groupId", width: 38, hidden: true },
    { header: "Option ID", key: "optionId", width: 38, hidden: true },
  ]
  variantsSheet.getColumn("optionPrice").numFmt = moneyFmt
  variantsSheet.getColumn("totalWithBase").numFmt = moneyFmt
  variantsSheet.getCell(1, 8).note = "Edit this column to change the option/size price."
  variantsSheet.getCell(1, 9).note = "Read-only preview: Base price + Option price."
  variantsSheet.getCell(1, 10).note = "Active or Hidden."
  styleHeader(variantsSheet, 10)

  for (const item of sortedItems) {
    const menuName = menuById.get(item.menuId)?.menu.name ?? ""
    const categoryName = catById.get(item.categoryId)?.category.name ?? item.categoryName ?? ""
    const itemGroups = item.optionGroupIds.map((id) => groupById.get(id)).filter((g): g is OptionGroup => Boolean(g))
    const fromMinor = startingPriceMinor(item, itemGroups)

    itemsSheet.addRow({
      menu: menuName,
      category: categoryName,
      item: item.name,
      description: item.description ?? "",
      basePrice: toMajorNumber(item.basePrice),
      fromPrice: toMajorNumber(fromMinor),
      options: optionSummaryText(itemGroups, item.basePrice, input.fmt),
      status: item.isActive ? "Active" : "Hidden",
      featured: item.isFeatured ? "Yes" : "No",
      itemId: item.id,
    })

    for (const g of itemGroups) {
      const rule = ruleLabel({ minSelect: g.minSelect, maxSelect: g.maxSelect })
      const sortedOpts = [...g.options].sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name))
      for (const o of sortedOpts) {
        variantsSheet.addRow({
          menu: menuName,
          category: categoryName,
          item: item.name,
          group: g.name,
          required: g.minSelect > 0 ? "Yes" : "No",
          rule,
          option: o.name,
          optionPrice: toMajorNumber(o.priceDelta),
          totalWithBase: toMajorNumber(Math.max(0, item.basePrice + o.priceDelta)),
          status: o.isActive ? "Active" : "Hidden",
          groupId: g.id,
          optionId: o.id,
        })
      }
    }
  }

  const buffer = await wb.xlsx.writeBuffer()
  return new Blob([buffer], { type: XLSX_MIME })
}

// ── Round-trip Excel import & diff parser ────────────────────────────────────

function cellText(v: CellValue): string {
  if (v === null || v === undefined) return ""
  if (typeof v === "string") return v.trim()
  if (typeof v === "number" || typeof v === "boolean") return String(v).trim()
  if (typeof v === "object") {
    if ("result" in v && v.result !== undefined) return cellText(v.result as CellValue)
    if ("richText" in v && Array.isArray(v.richText)) return v.richText.map((r) => r.text).join("").trim()
    if ("text" in v && typeof v.text === "string") return v.text.trim()
  }
  return ""
}

function parseMajorToMinor(raw: string, allowNegative = false): number | null {
  const cleaned = raw.replace(/[^0-9.,-]/g, "").replace(/,/g, "")
  if (!cleaned) return null
  const num = Number(cleaned)
  if (!Number.isFinite(num)) return null
  if (!allowNegative && num < 0) return null
  return Math.round(num * 100)
}

function parseBoolWord(raw: string, truthy: string[], falsy: string[]): boolean | null {
  const v = raw.trim().toLowerCase()
  if (truthy.includes(v)) return true
  if (falsy.includes(v)) return false
  return null
}

function findHeaderColumns(ws: Worksheet): Map<string, number> {
  const map = new Map<string, number>()
  const header = ws.getRow(1)
  header.eachCell((cell, col) => {
    const label = cellText(cell.value).toLowerCase()
    if (!label) return
    // Normalize headers like "Base price (₦)" → "base price"
    const clean = label.replace(/\s*\([^)]*\)\s*$/g, "").trim()
    map.set(clean, col)
  })
  return map
}

const norm = (s: string) => s.trim().toLowerCase()

export async function parseMenuWorkbook(
  buffer: ArrayBuffer,
  catalog: { fmt: CurrencyFormat; menus: Menu[]; categories: Category[]; items: Item[]; groups: OptionGroup[] }
): Promise<MenuImportPlan> {
  const ExcelJS = await excel()
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(buffer)

  const items: MenuImportItemPayload[] = []
  const options: MenuImportOptionPayload[] = []
  const changes: MenuImportChange[] = []
  const errors: MenuImportError[] = []
  let unchangedCount = 0

  const menuByName = new Map(catalog.menus.map((m) => [norm(m.name), m]))
  const categoryByMenuAndName = new Map<string, Category>()
  const categoryByName = new Map<string, Category[]>()
  for (const c of catalog.categories) {
    const menuName = catalog.menus.find((m) => m.id === c.menuId)?.name ?? ""
    categoryByMenuAndName.set(`${norm(menuName)}::${norm(c.name)}`, c)
    const list = categoryByName.get(norm(c.name)) ?? []
    list.push(c)
    categoryByName.set(norm(c.name), list)
  }
  const itemById = new Map(catalog.items.map((i) => [i.id, i]))
  const itemByKey = new Map(
    catalog.items.map((i) => {
      const mName = catalog.menus.find((m) => m.id === i.menuId)?.name ?? ""
      return [`${norm(mName)}::${norm(i.categoryName)}::${norm(i.name)}`, i]
    })
  )

  // ── 1. Parse "Items & Prices" ──────────────────────────────────────────────
  const itemsSheet = wb.getWorksheet(ITEMS_SHEET) ?? wb.worksheets[0]
  if (itemsSheet) {
    const cols = findHeaderColumns(itemsSheet)
    const colMenu = cols.get("menu")
    const colCategory = cols.get("category")
    const colItem = cols.get("item")
    const colDesc = cols.get("description")
    const colBase = cols.get("base price")
    const colStatus = cols.get("status")
    const colFeatured = cols.get("featured")
    const colId = cols.get("item id")

    if (!colItem || !colBase) {
      errors.push({ sheet: itemsSheet.name, row: 1, message: 'Missing required columns ("Item" and "Base price"). Use a sheet downloaded from Menus.' })
    } else {
      const seenItemIds = new Set<string>()
      for (let r = 2; r <= itemsSheet.rowCount; r++) {
        const row = itemsSheet.getRow(r)
        const name = cellText(row.getCell(colItem).value)
        const menuName = colMenu ? cellText(row.getCell(colMenu).value) : ""
        const categoryName = colCategory ? cellText(row.getCell(colCategory).value) : ""
        const rawBase = cellText(row.getCell(colBase).value)
        const rawId = colId ? cellText(row.getCell(colId).value) : ""
        if (!name && !menuName && !categoryName && !rawBase && !rawId) continue

        if (!name) {
          errors.push({ sheet: itemsSheet.name, row: r, message: "Item name is empty." })
          continue
        }
        const basePrice = rawBase === "" ? 0 : parseMajorToMinor(rawBase, false)
        if (basePrice === null) {
          errors.push({ sheet: itemsSheet.name, row: r, message: `Invalid base price "${rawBase}" for "${name}".` })
          continue
        }

        const existing = (rawId ? itemById.get(rawId) : undefined) ?? itemByKey.get(`${norm(menuName)}::${norm(categoryName)}::${norm(name)}`)
        const rawDesc = colDesc ? cellText(row.getCell(colDesc).value) : existing?.description ?? ""
        const description = rawDesc || null
        const rawStatus = colStatus ? cellText(row.getCell(colStatus).value) : ""
        const isActive = rawStatus ? parseBoolWord(rawStatus, ["active", "yes", "true", "1", "visible"], ["hidden", "inactive", "no", "false", "0"]) : (existing?.isActive ?? true)
        if (isActive === null) {
          errors.push({ sheet: itemsSheet.name, row: r, message: `Status for "${name}" must be "Active" or "Hidden" (got "${rawStatus}").` })
          continue
        }
        const rawFeatured = colFeatured ? cellText(row.getCell(colFeatured).value) : ""
        const isFeatured = rawFeatured ? parseBoolWord(rawFeatured, ["yes", "true", "1", "featured"], ["no", "false", "0", ""]) : (existing?.isFeatured ?? false)
        if (isFeatured === null) {
          errors.push({ sheet: itemsSheet.name, row: r, message: `Featured for "${name}" must be "Yes" or "No" (got "${rawFeatured}").` })
          continue
        }

        // Resolve target category (supports moving existing items or creating new ones)
        let targetCategory: Category | undefined
        if (categoryName) {
          targetCategory = menuName ? categoryByMenuAndName.get(`${norm(menuName)}::${norm(categoryName)}`) : undefined
          if (!targetCategory) {
            const byName = categoryByName.get(norm(categoryName)) ?? []
            if (byName.length === 1) targetCategory = byName[0]
            else if (menuName && menuByName.has(norm(menuName))) {
              const menu = menuByName.get(norm(menuName))!
              targetCategory = byName.find((c) => c.menuId === menu.id)
            }
          }
        }

        if (existing) {
          if (seenItemIds.has(existing.id)) {
            errors.push({ sheet: itemsSheet.name, row: r, message: `Duplicate row for "${existing.name}".` })
            continue
          }
          seenItemIds.add(existing.id)
          if (categoryName && !targetCategory) {
            errors.push({ sheet: itemsSheet.name, row: r, message: `Category "${categoryName}"${menuName ? ` in "${menuName}"` : ""} was not found.` })
            continue
          }
          const nextCategoryId = targetCategory?.id ?? existing.categoryId
          const diffs: string[] = []
          if (name !== existing.name) diffs.push(`Name: "${existing.name}" → "${name}"`)
          if (nextCategoryId !== existing.categoryId) diffs.push(`Category: ${existing.categoryName} → ${targetCategory?.name ?? categoryName}`)
          if ((description ?? "") !== (existing.description ?? "")) diffs.push("Description updated")
          if (basePrice !== existing.basePrice) diffs.push(`Base price: ${formatMoneyText(existing.basePrice, catalog.fmt)} → ${formatMoneyText(basePrice, catalog.fmt)}`)
          if (isActive !== existing.isActive) diffs.push(`Status: ${existing.isActive ? "Active" : "Hidden"} → ${isActive ? "Active" : "Hidden"}`)
          if (isFeatured !== existing.isFeatured) diffs.push(`Featured: ${existing.isFeatured ? "Yes" : "No"} → ${isFeatured ? "Yes" : "No"}`)

          if (diffs.length === 0) {
            unchangedCount++
            continue
          }
          items.push({ id: existing.id, categoryId: nextCategoryId, name, description, basePrice, isActive, isFeatured })
          changes.push({
            kind: "item-update",
            sheet: itemsSheet.name,
            row: r,
            label: name,
            context: targetCategory?.name ?? existing.categoryName,
            diffs,
            priceChanged: basePrice !== existing.basePrice,
          })
        } else {
          if (!targetCategory) {
            errors.push({
              sheet: itemsSheet.name,
              row: r,
              message: rawId
                ? `Item "${name}" could not be matched to an existing item or category.`
                : `New item "${name}" needs a valid existing Category${menuName ? ` in "${menuName}"` : ""}.`,
            })
            continue
          }
          items.push({ categoryId: targetCategory.id, name, description, basePrice, isActive, isFeatured })
          changes.push({
            kind: "item-create",
            sheet: itemsSheet.name,
            row: r,
            label: name,
            context: targetCategory.name,
            diffs: [`New item · ${formatMoneyText(basePrice, catalog.fmt)} · ${isActive ? "Active" : "Hidden"}`],
            priceChanged: basePrice > 0,
          })
        }
      }
    }
  }

  // ── 2. Parse "Options & Variants" ──────────────────────────────────────────
  const variantsSheet = wb.getWorksheet(VARIANTS_SHEET)
  if (variantsSheet) {
    const cols = findHeaderColumns(variantsSheet)
    const colGroup = cols.get("option group")
    const colOption = cols.get("option")
    const colPrice = cols.get("option price")
    const colStatus = cols.get("status")
    const colGroupId = cols.get("group id")
    const colOptionId = cols.get("option id")

    if (colOption && colPrice) {
      const optionById = new Map<string, { group: OptionGroup; option: OptionGroup["options"][number] }>()
      const optionByName = new Map<string, { group: OptionGroup; option: OptionGroup["options"][number] }>()
      for (const g of catalog.groups) {
        for (const o of g.options) {
          optionById.set(o.id, { group: g, option: o })
          optionByName.set(`${norm(g.name)}::${norm(o.name)}`, { group: g, option: o })
        }
      }

      // Shared option groups appear on multiple item rows; track edits per optionId so unchanged duplicates don't override an edit, while conflicting edits are flagged.
      const pendingByOptionId = new Map<string, { payload: MenuImportOptionPayload; change: MenuImportChange }>()
      const seenOptionIds = new Set<string>()

      for (let r = 2; r <= variantsSheet.rowCount; r++) {
        const row = variantsSheet.getRow(r)
        const groupName = colGroup ? cellText(row.getCell(colGroup).value) : ""
        const optionName = cellText(row.getCell(colOption).value)
        const rawPrice = cellText(row.getCell(colPrice).value)
        const rawGroupId = colGroupId ? cellText(row.getCell(colGroupId).value) : ""
        const rawOptionId = colOptionId ? cellText(row.getCell(colOptionId).value) : ""
        if (!optionName && !groupName && !rawPrice && !rawOptionId) continue

        if (!optionName) {
          errors.push({ sheet: variantsSheet.name, row: r, message: "Option name is empty." })
          continue
        }
        const priceDelta = rawPrice === "" ? 0 : parseMajorToMinor(rawPrice, true)
        if (priceDelta === null) {
          errors.push({ sheet: variantsSheet.name, row: r, message: `Invalid option price "${rawPrice}" for "${optionName}".` })
          continue
        }

        const matched =
          (rawOptionId ? optionById.get(rawOptionId) : undefined) ??
          optionByName.get(`${norm(groupName)}::${norm(optionName)}`)
        if (!matched || (rawGroupId && matched.group.id !== rawGroupId)) {
          errors.push({ sheet: variantsSheet.name, row: r, message: `Option "${optionName}" (${groupName || "unknown group"}) was not found. Add new options in Option groups.` })
          continue
        }

        const rawStatus = colStatus ? cellText(row.getCell(colStatus).value) : ""
        const isActive = rawStatus ? parseBoolWord(rawStatus, ["active", "yes", "true", "1", "visible"], ["hidden", "inactive", "no", "false", "0"]) : matched.option.isActive
        if (isActive === null) {
          errors.push({ sheet: variantsSheet.name, row: r, message: `Status for option "${optionName}" must be "Active" or "Hidden" (got "${rawStatus}").` })
          continue
        }

        const diffs: string[] = []
        if (optionName !== matched.option.name) diffs.push(`Name: "${matched.option.name}" → "${optionName}"`)
        if (priceDelta !== matched.option.priceDelta) diffs.push(`Price: ${formatMoneyText(matched.option.priceDelta, catalog.fmt)} → ${formatMoneyText(priceDelta, catalog.fmt)}`)
        if (isActive !== matched.option.isActive) diffs.push(`Status: ${matched.option.isActive ? "Active" : "Hidden"} → ${isActive ? "Active" : "Hidden"}`)

        if (diffs.length === 0) {
          if (!seenOptionIds.has(matched.option.id)) {
            seenOptionIds.add(matched.option.id)
            unchangedCount++
          }
          continue
        }

        const payload: MenuImportOptionPayload = {
          groupId: matched.group.id,
          optionId: matched.option.id,
          name: optionName,
          priceDelta,
          isActive,
        }
        const prev = pendingByOptionId.get(matched.option.id)
        if (prev) {
          const same = prev.payload.name === payload.name && prev.payload.priceDelta === payload.priceDelta && prev.payload.isActive === payload.isActive
          if (!same) {
            errors.push({
              sheet: variantsSheet.name,
              row: r,
              message: `Conflicting edits for shared option "${matched.option.name}" in "${matched.group.name}" (row ${prev.change.row} vs row ${r}).`,
            })
          }
          continue
        }

        seenOptionIds.add(matched.option.id)
        pendingByOptionId.set(matched.option.id, {
          payload,
          change: {
            kind: "option-update",
            sheet: variantsSheet.name,
            row: r,
            label: optionName,
            context: matched.group.name,
            diffs,
            priceChanged: priceDelta !== matched.option.priceDelta,
          },
        })
      }

      for (const entry of pendingByOptionId.values()) {
        options.push(entry.payload)
        changes.push(entry.change)
      }
    }
  }

  return { items, options, changes, errors, unchangedCount }
}
