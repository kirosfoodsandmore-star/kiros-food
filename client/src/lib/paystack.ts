// Paystack InlineJS v2 popup helper. Keeps the customer inside the storefront so checkout never
// hangs on checkout.paystack.com waiting for a redirect; falls back to the hosted redirect URL if
// Paystack's popup script is blocked or unavailable.

interface PaystackPopupCallbacks {
  onSuccess?: (transaction: { reference?: string; status?: string }) => void
  onCancel?: () => void
  onError?: (error: { message?: string }) => void
}

interface PaystackPopInstance {
  resumeTransaction(accessCode: string, callbacks?: PaystackPopupCallbacks): void
}

type PaystackPopCtor = new () => PaystackPopInstance

declare global {
  interface Window {
    PaystackPop?: PaystackPopCtor
  }
}

const SCRIPT_ID = "paystack-inline-v2"
const SCRIPT_SRC = "https://js.paystack.co/v2/inline.js"

let scriptPromise: Promise<PaystackPopCtor | null> | null = null

function loadPaystackInline(): Promise<PaystackPopCtor | null> {
  if (typeof window === "undefined" || typeof document === "undefined") return Promise.resolve(null)
  if (window.PaystackPop) return Promise.resolve(window.PaystackPop)
  if (scriptPromise) return scriptPromise

  scriptPromise = new Promise((resolve) => {
    const finish = (ctor: PaystackPopCtor | null) => {
      if (!ctor) scriptPromise = null
      resolve(ctor)
    }
    const timeout = window.setTimeout(() => finish(null), 8_000)
    const onDone = () => {
      window.clearTimeout(timeout)
      finish(window.PaystackPop ?? null)
    }
    const existing = document.getElementById(SCRIPT_ID) as HTMLScriptElement | null
    if (existing) {
      existing.addEventListener("load", onDone, { once: true })
      existing.addEventListener("error", onDone, { once: true })
      return
    }
    const script = document.createElement("script")
    script.id = SCRIPT_ID
    script.src = SCRIPT_SRC
    script.async = true
    script.onload = onDone
    script.onerror = onDone
    document.head.appendChild(script)
  })
  return scriptPromise
}

export async function openPaystackCheckout(input: {
  accessCode?: string | null
  authorizationUrl: string
  onSuccess: () => void | Promise<void>
  onCancel?: () => void
}): Promise<"popup" | "redirect"> {
  if (input.accessCode) {
    const PaystackPop = await loadPaystackInline()
    if (PaystackPop) {
      try {
        const popup = new PaystackPop()
        popup.resumeTransaction(input.accessCode, {
          onSuccess: () => {
            void input.onSuccess()
          },
          onCancel: () => {
            input.onCancel?.()
          },
        })
        return "popup"
      } catch {
        // Fall through to hosted redirect if the popup cannot open.
      }
    }
  }
  window.location.assign(input.authorizationUrl)
  return "redirect"
}
