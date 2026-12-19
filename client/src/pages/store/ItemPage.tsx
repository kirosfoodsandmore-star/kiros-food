import { ChevronRight, X } from "lucide-react"
import { useEffect, useMemo, useRef, useState } from "react"
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom"
import { toast } from "sonner"
import { Money } from "@/components/shared/Money"
import { QuantityStepper } from "@/components/shared/QuantityStepper"
import { ErrorState } from "@/components/shared/States"
import { ItemCard } from "@/components/store/ItemCard"
import { OptionGroupPanel } from "@/components/store/OptionGroupPanel"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { Textarea } from "@/components/ui/textarea"
import { useStore } from "@/contexts/StoreContext"
import { useCart } from "@/hooks/useCart"
import { useStoreItem } from "@/hooks/useStore"
import { trackAddToCart, trackViewContent } from "@/lib/metaPixel"
import { cn } from "@/lib/utils"
import { useStoreSession } from "@/stores/storeSession"
import { ItemGallery } from "@/components/store/ItemGallery"

export default function ItemPage() {
  const { slug, fmt, profile } = useStore()
  const { itemId } = useParams()
  const [params] = useSearchParams()
  const editingLineId = params.get("line")
  const navigate = useNavigate()
  const { branchId, open } = useStoreSession()
  const { data: item, isLoading, error, refetch } = useStoreItem(slug, itemId ?? null, branchId)
  const { cart, addLine, updateLine } = useCart()
  const editingLine = editingLineId ? cart?.lines.find((l) => l.id === editingLineId) : undefined

  const [selected, setSelected] = useState<Record<string, string[]>>({})
  const [variantQty, setVariantQty] = useState<Record<string, number>>({})
  const [qty, setQty] = useState(1)
  const [note, setNote] = useState("")
  const [showErrors, setShowErrors] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const viewedItemIdRef = useRef<string | null>(null)

  /**
   * Single-group, option-priced items (e.g. Granola 500 g / 1 kg, Chia pudding Medium / Big, Grilled Protein)
   * let customers pick independent quantities for each variant in one step (e.g. 5 × 500 g + 6 × 1 kg).
   */
  const variantGroup = useMemo(() => {
    if (!item || editingLine || item.basePrice !== 0 || item.optionGroups.length !== 1) return null
    const g = item.optionGroups[0]
    if (g.minSelect > 1 || g.maxSelect < 1 || g.options.length === 0) return null
    if (!g.options.every((o) => o.priceDelta > 0)) return null
    return g
  }, [item, editingLine])

  useEffect(() => {
    if (!item || viewedItemIdRef.current === item.id) return
    viewedItemIdRef.current = item.id
    trackViewContent({ contentId: item.id, contentName: item.name, valueMinor: item.fromPrice, currency: profile.currencyCode })
  }, [item, profile.currencyCode])

  // Preselect: the line being edited. Otherwise customers make every choice themselves (a salad's base and
  // dressing must be picked, not defaulted); only a required single choice with one available option is filled in.
  useEffect(() => {
    if (!item) return
    const next: Record<string, string[]> = {}
    for (const g of item.optionGroups) {
      if (editingLine) next[g.id] = editingLine.options.filter((o) => o.groupId === g.id).map((o) => o.optionId)
      else {
        const available = g.options.filter((o) => o.isAvailable)
        next[g.id] = g.required && g.maxSelect === 1 && available.length === 1 ? [available[0].id] : []
      }
    }
    setSelected(next)
    setVariantQty({})
    setShowErrors(false)
    if (editingLine) {
      setQty(editingLine.quantity)
      setNote(editingLine.note ?? "")
    }
  }, [item, editingLine])

  const { unitPrice, total, totalQty, ok, missing } = useMemo(() => {
    if (!item) return { unitPrice: 0, total: 0, totalQty: 0, ok: false, missing: [] as string[] }
    if (variantGroup) {
      let sum = 0
      let count = 0
      let valid = true
      const pickedPrices: number[] = []
      for (const o of variantGroup.options) {
        const n = variantQty[o.id] ?? 0
        if (n <= 0) continue
        if (!o.isAvailable) valid = false
        count += n
        sum += o.priceDelta * n
        pickedPrices.push(o.priceDelta)
      }
      const singleUnit = pickedPrices.length === 1 ? pickedPrices[0] : 0
      const hasPick = count > 0
      return {
        unitPrice: singleUnit,
        total: sum,
        totalQty: count,
        ok: valid && hasPick && item.isAvailable,
        missing: hasPick ? [] : [variantGroup.name],
      }
    }
    let delta = 0
    let valid = true
    const missing: string[] = []
    for (const g of item.optionGroups) {
      const ids = selected[g.id] ?? []
      if (ids.length < g.minSelect || ids.length > g.maxSelect) valid = false
      if (ids.length < g.minSelect) missing.push(g.minSelect - ids.length === g.minSelect ? g.name : `${g.minSelect - ids.length} more ${g.name.toLowerCase()}`)
      for (const id of ids) {
        const o = g.options.find((x) => x.id === id)
        if (!o || !o.isAvailable) valid = false
        delta += o?.priceDelta ?? 0
      }
    }
    const unitPrice = Math.max(0, item.basePrice + delta)
    return { unitPrice, total: unitPrice * qty, totalQty: qty, ok: valid && item.isAvailable, missing }
  }, [item, variantGroup, variantQty, selected, qty])

  const submit = async () => {
    if (!item) return
    if (!ok) return setShowErrors(true)
    if (!branchId) {
      // With branches hidden there is no picker to open: the shop is still choosing its default branch.
      if (profile.showBranches) return open("branch")
      return void toast.message("Still loading the menu. Try again in a moment.")
    }
    if (variantGroup) {
      const picks = variantGroup.options
        .map((o) => ({ option: o, count: variantQty[o.id] ?? 0 }))
        .filter((p) => p.count > 0)
      if (picks.length === 0) return setShowErrors(true)
      setSubmitting(true)
      try {
        for (const p of picks) {
          await addLine.mutateAsync({ itemId: item.id, quantity: p.count, note: note || null, selectedOptionIds: [p.option.id] })
        }
        trackAddToCart({ contentId: item.id, contentName: item.name, valueMinor: total, currency: profile.currencyCode, quantity: totalQty })
        toast.success(`${totalQty > 1 ? `${totalQty}× ` : ""}${item.name} added to your bag`)
        open("cart")
        navigate(`/${slug}/menu`)
      } catch (err) {
        toast.error((err as Error).message)
      } finally {
        setSubmitting(false)
      }
      return
    }
    const selectedOptionIds = Object.values(selected).flat()
    const done = () => {
      toast.success(editingLine ? "Bag updated" : `${qty > 1 ? `${qty}× ` : ""}${item.name} added to your bag`)
      open("cart")
      navigate(`/${slug}/menu`)
    }
    if (editingLine) updateLine.mutate({ lineId: editingLine.id, quantity: qty, note: note || null, selectedOptionIds }, { onSuccess: done, onError: (e) => toast.error(e.message) })
    else
      addLine.mutate(
        { itemId: item.id, quantity: qty, note: note || null, selectedOptionIds },
        {
          onSuccess: () => {
            trackAddToCart({ contentId: item.id, contentName: item.name, valueMinor: total, currency: profile.currencyCode, quantity: qty })
            done()
          },
          onError: (e) => toast.error(e.message),
        }
      )
  }

  if (isLoading) {
    return (
      <div className="grid grid-cols-1 gap-6 py-6 md:grid-cols-2">
        <Skeleton className="aspect-square" />
        <div className="space-y-3">
          <Skeleton className="h-8 w-2/3" />
          <Skeleton className="h-20" />
          <Skeleton className="h-40" />
        </div>
      </div>
    )
  }
  if (error || !item) return <div className="py-8"><ErrorState message="This item could not be loaded." onRetry={() => void refetch()} /></div>

  return (
    // grid-cols-1 is minmax(0,1fr): without it the single column grows to fit its widest content (the "Goes well with" row) and pushes the picture past the screen edge on phones.
    <div className="relative grid grid-cols-1 gap-6 py-6 md:grid-cols-2" data-cy="item-page">
      <Button variant="outline" size="icon" className="absolute right-0 top-6 z-10 rounded-full" onClick={() => navigate(`/${slug}/menu`)} aria-label="Back to menu" data-cy="item-close">
        <X />
      </Button>
      <ItemGallery key={item.id} name={item.name} hint={item.categoryName} images={item.images ?? []} fallbackUrl={item.imageUrl} />
      <div className="min-w-0 space-y-5 pb-28 md:pb-0">
        <nav className="flex items-center gap-1 text-xs text-muted-foreground" aria-label="Breadcrumb">
          <Link to={`/${slug}/menu`} className="hover:underline">{item.menuName}</Link>
          <ChevronRight className="size-3" />
          <Link to={`/${slug}/menu#cat-${item.categoryId}`} className="hover:underline">{item.categoryName}</Link>
        </nav>
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold sm:text-3xl">{item.name}</h1>
            {!item.isAvailable ? <Badge variant="danger">Sold out</Badge> : null}
          </div>
          <p className="mt-1 text-lg font-medium" data-cy="item-price">
            {unitPrice > 0 && (unitPrice !== item.basePrice || !item.hasPricedVariants) ? (
              <Money value={unitPrice} fmt={fmt} />
            ) : (
              <>
                {item.hasPricedVariants ? <span className="text-sm font-normal text-muted-foreground">From </span> : null}
                <Money value={item.fromPrice} fmt={fmt} />
              </>
            )}
          </p>
          {item.description ? <p className="mt-2 text-muted-foreground">{item.description}</p> : null}
        </div>
        <div className="space-y-3">
          {variantGroup ? (
            <section className={cn("rounded-xl border bg-card", showErrors && totalQty === 0 && "border-destructive")} data-cy={`option-group-${variantGroup.id}`}>
              <div className="flex items-center justify-between gap-2 p-4">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-display font-semibold">{variantGroup.name}</h3>
                    <Badge variant={totalQty > 0 ? "success" : "warning"}>Required</Badge>
                  </div>
                  <p className="text-sm text-muted-foreground" data-cy="option-group-rule">
                    Choose quantities for any size or option{variantGroup.helpText ? ` · ${variantGroup.helpText}` : ""}
                  </p>
                  {showErrors && totalQty === 0 ? <p className="text-sm font-medium text-destructive">Please choose at least one.</p> : null}
                </div>
                <span className="shrink-0 text-sm text-muted-foreground" aria-live="polite" data-cy="option-group-counter">
                  {totalQty > 0 ? `${totalQty} selected` : "0 selected"}
                </span>
              </div>
              <div className="divide-y border-t px-2 pb-2">
                {variantGroup.options.map((o) => {
                  const count = variantQty[o.id] ?? 0
                  return (
                    <div
                      key={o.id}
                      onClick={() => {
                        if (o.isAvailable && count === 0) setVariantQty((prev) => ({ ...prev, [o.id]: 1 }))
                      }}
                      className={cn(
                        "flex items-center justify-between gap-3 rounded-lg px-2 py-3 transition-colors",
                        o.isAvailable && count === 0 && "cursor-pointer hover:bg-muted",
                        count > 0 && "bg-secondary/35",
                        !o.isAvailable && "opacity-50"
                      )}
                      data-cy={`option-${o.id}`}
                    >
                      <div className="min-w-0 flex-1">
                        <p className="font-medium leading-snug">{o.name}</p>
                        <p className="text-sm text-muted-foreground">
                          <Money value={o.priceDelta} fmt={fmt} />
                        </p>
                      </div>
                      {o.isAvailable ? (
                        <div onClick={(e) => e.stopPropagation()}>
                          <QuantityStepper
                            value={count}
                            min={0}
                            max={99}
                            size="sm"
                            onChange={(next) => setVariantQty((prev) => ({ ...prev, [o.id]: Math.max(0, next) }))}
                          />
                        </div>
                      ) : (
                        <span className="text-xs font-medium text-muted-foreground">Sold out</span>
                      )}
                    </div>
                  )
                })}
              </div>
            </section>
          ) : (
            item.optionGroups.map((g) => (
              <OptionGroupPanel
                key={g.id}
                group={g}
                selected={selected[g.id] ?? []}
                onChange={(ids) => setSelected((s) => ({ ...s, [g.id]: ids }))}
                fmt={fmt}
                showError={showErrors}
                asFullPrice={item.basePrice === 0 && g.required && g.maxSelect === 1}
              />
            ))
          )}
        </div>
        <div>
          <label htmlFor="item-note" className="text-sm font-medium">Note for the kitchen (optional)</label>
          <Textarea id="item-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="No onions, dressing on the side…" maxLength={255} className="mt-1" data-cy="item-note" />
          <p className="mt-1 text-xs text-muted-foreground">We'll pass this on and do our best, but we can't always promise every change.</p>
        </div>
        {item.recommendations.length > 0 ? (
          <section>
            <h2 className="text-lg font-semibold">Goes well with</h2>
            <div className="mt-2 flex gap-3 overflow-x-auto pb-2 scrollbar-none">
              {item.recommendations.map((r) => (
                <div key={r.id} className="w-44 shrink-0">
                  <ItemCard item={r} slug={slug} fmt={fmt} />
                </div>
              ))}
            </div>
          </section>
        ) : null}
      </div>
      <div className="fixed inset-x-0 bottom-0 z-30 border-t bg-card/95 p-3 backdrop-blur safe-bottom md:sticky md:col-span-2 md:rounded-xl md:border" data-cy="item-footer">
        <div className="mx-auto flex max-w-6xl items-center gap-3">
          {!variantGroup ? <QuantityStepper value={qty} onChange={setQty} /> : null}
          <Button className="flex-1" size="lg" variant="accent" disabled={!item.isAvailable} loading={submitting || addLine.isPending || updateLine.isPending} onClick={() => void submit()} data-cy="add-to-bag">
            {editingLine ? "Update bag" : variantGroup && totalQty > 1 ? `Add ${totalQty} to bag` : "Add to bag"}
            {total > 0 ? <> · <Money value={total} fmt={fmt} /></> : null}
          </Button>
        </div>
        {!ok && item.isAvailable ? (
          <p className={cn("mt-1 text-center text-xs", showErrors ? "text-destructive" : "text-muted-foreground")} data-cy="item-missing">
            {missing.length > 0 ? `Still to choose: ${missing.join(", ")}.` : "Some choices are no longer available. Please change them to continue."}
          </p>
        ) : null}
      </div>
    </div>
  )
}
