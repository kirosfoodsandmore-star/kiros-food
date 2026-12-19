// Meta Pixel (formerly Facebook Pixel) integration for the customer storefront.
// Loads the official fbevents.js base script into <head> only when a valid numeric Pixel ID
// is configured (from Settings → Brand & storefront, or VITE_META_PIXEL_ID), and exposes
// typed helpers for standard e-commerce & lead events.

type FbqFn = ((...args: unknown[]) => void) & {
  callMethod?: (...args: unknown[]) => void
  queue?: unknown[][]
  push?: (...args: unknown[]) => void
  loaded?: boolean
  version?: string
}

declare global {
  interface Window {
    fbq?: FbqFn
    _fbq?: FbqFn
  }
}

const PIXEL_ID_RE = /^\d{10,20}$/
const SCRIPT_ID = "meta-pixel-fbevents"
const PENDING_PURCHASES_KEY = "kiros.metaPixel.pendingPurchases"
const TRACKED_PURCHASES_KEY = "kiros.metaPixel.trackedPurchases"

const initializedPixels = new Set<string>()
let lastTrackedPath: string | null = null

/** Normalize and validate a Meta Pixel ID (10–20 numeric digits). */
export function normalizePixelId(value: string | null | undefined): string | null {
  const trimmed = (value ?? "").trim()
  return PIXEL_ID_RE.test(trimmed) ? trimmed : null
}

/** Resolve active Pixel ID: restaurant setting wins, falling back to VITE_META_PIXEL_ID. */
export function resolveMetaPixelId(storePixelId: string | null | undefined): string | null {
  const envFallback = import.meta.env.VITE_META_PIXEL_ID as string | undefined
  return normalizePixelId(storePixelId) ?? normalizePixelId(envFallback)
}

/** Convert integer minor units (e.g. kobo) to major currency units (e.g. NGN). */
function toMajor(minor: number): number {
  return Math.round(minor) / 100
}

function ensureBaseScript(): FbqFn | null {
  if (typeof window === "undefined" || typeof document === "undefined") return null
  if (!window.fbq) {
    const fbq: FbqFn = (...args: unknown[]) => {
      if (fbq.callMethod) fbq.callMethod(...args)
      else fbq.queue?.push(args)
    }
    fbq.push = fbq
    fbq.loaded = true
    fbq.version = "2.0"
    fbq.queue = []
    window.fbq = fbq
    if (!window._fbq) window._fbq = fbq
  }
  if (!document.getElementById(SCRIPT_ID) && !document.querySelector('script[src*="connect.facebook.net/en_US/fbevents.js"]')) {
    const script = document.createElement("script")
    script.id = SCRIPT_ID
    script.async = true
    script.src = "https://connect.facebook.net/en_US/fbevents.js"
    document.head.appendChild(script)
  }
  return window.fbq
}

/** Load the Meta Pixel base script into <head> and initialize the given Pixel ID once. */
export function initMetaPixel(pixelId: string | null | undefined): boolean {
  const id = normalizePixelId(pixelId)
  if (!id) return false
  const fbq = ensureBaseScript()
  if (!fbq) return false
  if (!initializedPixels.has(id)) {
    fbq("init", id)
    initializedPixels.add(id)
  }
  return true
}

function track(event: string, params?: Record<string, unknown>, options?: { eventID?: string }): void {
  if (initializedPixels.size === 0 || typeof window === "undefined" || !window.fbq) return
  if (options?.eventID) window.fbq("track", event, params ?? {}, options)
  else if (params) window.fbq("track", event, params)
  else window.fbq("track", event)
}

/** Track a PageView, deduplicating identical consecutive paths (e.g. React StrictMode double-mounts). */
export function trackPageView(path: string): void {
  if (initializedPixels.size === 0) return
  if (lastTrackedPath === path) return
  lastTrackedPath = path
  track("PageView")
}

export function trackViewContent(input: { contentId: string; contentName: string; valueMinor: number; currency: string }): void {
  track("ViewContent", {
    content_type: "product",
    content_ids: [input.contentId],
    content_name: input.contentName,
    value: toMajor(input.valueMinor),
    currency: input.currency,
  })
}

export function trackAddToCart(input: { contentId: string; contentName: string; valueMinor: number; currency: string; quantity: number }): void {
  track("AddToCart", {
    content_type: "product",
    content_ids: [input.contentId],
    content_name: input.contentName,
    value: toMajor(input.valueMinor),
    currency: input.currency,
    num_items: input.quantity,
  })
}

export function trackInitiateCheckout(input: { contentIds: string[]; numItems: number; valueMinor: number; currency: string }): void {
  track("InitiateCheckout", {
    content_type: "product",
    content_ids: input.contentIds,
    num_items: input.numItems,
    value: toMajor(input.valueMinor),
    currency: input.currency,
  })
}

export function trackLead(contentName = "Contact form"): void {
  track("Lead", { content_name: contentName })
}

export function trackCompleteRegistration(method?: string): void {
  track("CompleteRegistration", method ? { content_name: method } : undefined)
}

export function trackSearch(searchString: string): void {
  const q = searchString.trim()
  if (!q) return
  track("Search", { search_string: q })
}

// ── Purchase deduplication across checkout redirects and page refreshes ──────

function readIds(key: string): string[] {
  try {
    const raw = sessionStorage.getItem(key)
    const parsed = raw ? (JSON.parse(raw) as unknown) : []
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : []
  } catch {
    return []
  }
}

function writeIds(key: string, ids: string[]): void {
  try {
    sessionStorage.setItem(key, JSON.stringify(ids.slice(-20)))
  } catch {
    /* ignore blocked storage */
  }
}

/** Remember an order placed in this browser session so Purchase fires once it is paid/submitted. */
export function rememberPendingPurchase(orderId: string): void {
  const ids = readIds(PENDING_PURCHASES_KEY)
  if (!ids.includes(orderId)) writeIds(PENDING_PURCHASES_KEY, [...ids, orderId])
}

/**
 * Fire Meta's Purchase event once per session-placed order after payment completes
 * (Paystack paid, or bank transfer receipt submitted/confirmed).
 */
export function trackPurchaseIfPending(input: { orderId: string; valueMinor: number; currency: string; contentIds: string[]; numItems: number }): void {
  if (initializedPixels.size === 0) return
  const pending = readIds(PENDING_PURCHASES_KEY)
  if (!pending.includes(input.orderId)) return
  const tracked = readIds(TRACKED_PURCHASES_KEY)
  if (tracked.includes(input.orderId)) return

  track(
    "Purchase",
    {
      content_type: "product",
      content_ids: input.contentIds,
      num_items: input.numItems,
      value: toMajor(input.valueMinor),
      currency: input.currency,
    },
    { eventID: input.orderId }
  )

  writeIds(TRACKED_PURCHASES_KEY, [...tracked, input.orderId])
  writeIds(
    PENDING_PURCHASES_KEY,
    pending.filter((id) => id !== input.orderId)
  )
}
