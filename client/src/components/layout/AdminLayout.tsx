// Portal shell: collapsible sidebar (sheet on mobile), top bar with the restaurant name, theme toggle and account menu.
// Connects the staff socket and plays a sound on new orders. The rider portal uses the same shell with the rider's own
// sidebar (portal="rider"), so riders and admins get the same layout without the rider ever seeing admin screens.
import { ExternalLink, LogOut, Menu as MenuIcon, PanelLeftClose, PanelLeftOpen, User, Volume2, VolumeX } from "lucide-react"
import { Suspense, useCallback, useEffect, useRef, useState } from "react"
import { Link, Outlet, useLocation, useNavigate } from "react-router-dom"
import { toast } from "sonner"
import { PushGuide } from "@/components/onboarding/PushGuide"
import { BrandLogo } from "@/components/shared/BrandLogo"
import { PageLoader } from "@/components/shared/PageLoader"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet"
import { useAuth } from "@/contexts/AuthContext"
import { ThemeMenu } from "@/components/shared/ThemeSwitcher"
import { useLiveOrderInvalidation } from "@/hooks/useAdminOrders"
import { useDeliveryAlerts } from "@/hooks/useDeliveryAlerts"
import { usePersistedState } from "@/hooks/usePersistedState"
import { useSocketEvent } from "@/hooks/useSocketEvent"
import { armChime, playChime } from "@/lib/chime"
import { refreshPush } from "@/lib/push"
import { connectSocket } from "@/lib/socket"
import { initials, cn } from "@/lib/utils"
import type { OrderSummary } from "@/types/store.types"
import { AdminNav } from "./AdminNav"
import { RiderNav } from "./RiderNav"

export default function AdminLayout({ portal = "admin" }: { portal?: "admin" | "rider" }) {
  const rider = portal === "rider"
  const { session, signOut, canAny } = useAuth()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [sidebarCollapsed, setSidebarCollapsed] = usePersistedState("kiros.admin.sidebar.collapsed", false)
  const [sound, setSound] = usePersistedState("kiros.admin.sound", true)
  const soundRef = useRef(sound)
  soundRef.current = sound
  // Only people who act on new orders (accept, confirm a payment, reject) get the new-order chime. A rider can see
  // orders but has nothing to do with a new one; they get their own alert when a delivery is assigned to them.
  const handlesOrders = canAny("orders.update_status", "orders.reject", "payments.confirm")
  const handlesOrdersRef = useRef(handlesOrders)
  handlesOrdersRef.current = handlesOrders
  // A customer saying they've paid by transfer is the first sign of that order, and only those who can confirm it need the alert.
  const confirmsPayments = canAny("payments.confirm")
  const confirmsPaymentsRef = useRef(confirmsPayments)
  confirmsPaymentsRef.current = confirmsPayments
  // A customer's chat message goes to whoever can read chats (the server only sends it to them for their branches).
  const readsChats = canAny("chat.view")
  const readsChatsRef = useRef(readsChats)
  readsChatsRef.current = readsChats
  // Already reading that order (its page shows the chat live), so a pop-up would only repeat what's on screen.
  const { pathname } = useLocation()
  const pathRef = useRef(pathname)
  pathRef.current = pathname

  useEffect(() => {
    connectSocket("staff")
  }, [])
  // Browsers keep audio locked until the first tap or key press; unlock it so an alert that arrives later can sound.
  useEffect(() => armChime(), [])
  // Notifications already allowed on this device: keep the server's copy of the token current for whoever is signed in.
  useEffect(() => {
    void refreshPush()
  }, [])
  // The rider portal can be installed to the Home Screen as its own app (and iPhones only deliver notifications to an installed app).
  useEffect(() => {
    if (!rider) return
    // iPhones ignore the manifest's icons and want their own touch icon.
    // index.html already carries the customer app's manifest and touch icon, and a browser reads the FIRST of each, so
    // take those out while the rider portal is open (and put them back when it closes).
    const customer = Array.from(document.head.querySelectorAll<HTMLLinkElement>('link[rel="manifest"], link[rel="apple-touch-icon"]'))
    customer.forEach((l) => l.remove())
    const links = [
      { rel: "manifest", href: "/rider.webmanifest" },
      { rel: "apple-touch-icon", href: "/rider-apple-touch-icon.png" },
    ].map((l) => Object.assign(document.createElement("link"), l))
    links.forEach((l) => document.head.appendChild(l))
    return () => {
      links.forEach((l) => l.remove())
      customer.forEach((l) => document.head.appendChild(l))
    }
  }, [rider])
  const onNewOrder = useCallback((o: OrderSummary) => {
    if (!handlesOrdersRef.current) return
    if (soundRef.current) playChime()
    toast.success(`New order ${o.number} · ${o.branchName}`, { action: { label: "Open", onClick: () => navigate(`/admin/orders/${o.id}`) } })
  }, [navigate])
  useSocketEvent<OrderSummary>("staff", "order:new", onNewOrder)
  const onPaymentClaimed = useCallback((o: OrderSummary) => {
    if (!confirmsPaymentsRef.current) return
    if (soundRef.current) playChime()
    toast.info(`Payment to confirm · ${o.number}`, { description: o.branchName, duration: 15_000, action: { label: "Open", onClick: () => navigate(`/admin/orders/${o.id}`) } })
  }, [navigate])
  useSocketEvent<OrderSummary>("staff", "payment:claimed", onPaymentClaimed)
  const onChatMessage = useCallback((m: { orderId: string; orderNumber: string; authorType: "staff" | "customer"; authorName: string; preview: string }) => {
    if (m.authorType !== "customer" || !readsChatsRef.current) return
    if (pathRef.current.startsWith(`/admin/orders/${m.orderId}`)) return
    if (soundRef.current) playChime()
    toast.info(`New message · ${m.orderNumber}`, { description: `${m.authorName}: ${m.preview}`, duration: 15_000, action: { label: "Open", onClick: () => navigate(`/admin/orders/${m.orderId}`) } })
  }, [navigate])
  useSocketEvent("staff", "chat:message", onChatMessage)
  // A delivery handed to this person (a rider, or a manager who also rides): the server tells them alone.
  useDeliveryAlerts(sound, rider ? "/rider" : "/admin/deliveries")
  // The sidebar's order count has to move on every page, not only the ones that list orders.
  useLiveOrderInvalidation()

  const desktopNav = rider ? <RiderNav compact={sidebarCollapsed} /> : <AdminNav compact={sidebarCollapsed} />
  const mobileNav = rider ? <RiderNav onNavigate={() => setOpen(false)} /> : <AdminNav onNavigate={() => setOpen(false)} />

  const brand = (
    <BrandLogo slug={session?.restaurant.slug} logoUrl={session?.restaurant.logoUrl} name={session?.restaurant.name} />
  )

  // Scrolling model: the document scrolls the main column (so mobile browser chrome collapses naturally);
  // the header is sticky, and the desktop sidebar is pinned to the viewport with its own scroll area.
  return (
    <div className="flex min-h-dvh">
      <aside
        className={cn(
          "sticky top-0 hidden h-dvh shrink-0 flex-col border-r bg-card transition-[width] duration-200 motion-reduce:transition-none lg:flex print:hidden!",
          sidebarCollapsed ? "w-16" : "w-60"
        )}
        data-cy={rider ? "rider-sidebar" : "admin-sidebar"}
        data-collapsed={sidebarCollapsed ? "true" : "false"}
      >
        <div className={cn("flex h-14 shrink-0 items-center border-b font-display font-semibold", sidebarCollapsed ? "justify-center px-2" : "gap-2 px-4")}>
          {sidebarCollapsed ? (
            <button
              type="button"
              onClick={() => setSidebarCollapsed(false)}
              className="grid size-9 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              aria-label="Expand sidebar"
              title="Expand sidebar"
              data-cy="sidebar-expand"
            >
              <PanelLeftOpen className="size-4" />
            </button>
          ) : (
            brand
          )}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain scrollbar-thin">{desktopNav}</div>
      </aside>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="left" className="p-0" aria-describedby={undefined} data-cy={rider ? "rider-nav-drawer" : "admin-nav-drawer"}>
          <SheetTitle className="flex h-14 shrink-0 items-center gap-2 border-b px-4 text-base">{brand}</SheetTitle>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain scrollbar-thin">{mobileNav}</div>
        </SheetContent>
      </Sheet>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-card/95 px-3 backdrop-blur sm:px-5 print:hidden!" data-cy={rider ? "rider-header" : "admin-header"}>
          <Button variant="ghost" size="icon" className="lg:hidden" onClick={() => setOpen(true)} aria-label="Open navigation" data-cy="admin-nav-toggle">
            <MenuIcon />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="hidden lg:inline-flex"
            onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
            aria-label={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            title={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            data-cy="sidebar-collapse-toggle"
          >
            {sidebarCollapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
          </Button>
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-2 truncate font-display font-semibold">
              {session?.restaurant.name}
              {rider ? <span className="rounded-full bg-primary/10 px-2 py-0.5 font-sans text-xs font-semibold text-primary">Rider</span> : null}
            </p>
          </div>
          {rider ? null : (
            <Button variant="ghost" size="icon" asChild aria-label="Open storefront">
              <a href={`/${session?.restaurant.slug}`} target="_blank" rel="noreferrer" data-cy="open-storefront">
                <ExternalLink />
              </a>
            </Button>
          )}
          <Button variant="ghost" size="icon" onClick={() => setSound(!sound)} aria-label={sound ? (rider ? "Mute delivery alerts" : "Mute new-order sound") : rider ? "Unmute delivery alerts" : "Unmute new-order sound"} data-cy="sound-toggle">
            {sound ? <Volume2 /> : <VolumeX />}
          </Button>
          <ThemeMenu />
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button type="button" className="grid size-9 place-items-center rounded-full bg-secondary text-sm font-semibold text-secondary-foreground" aria-label="Account menu" data-cy="account-menu">
                {initials(session?.user.name)}
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <div className="px-2 py-1.5 text-xs text-muted-foreground">
                <p className="font-medium text-foreground">{session?.user.name}</p>
                <p>{session?.user.roleName}</p>
              </div>
              <DropdownMenuSeparator />
              <DropdownMenuItem asChild>
                <Link to={rider ? "/rider/account" : "/admin/me"} data-cy="menu-my-account"><User /> My account</Link>
              </DropdownMenuItem>
              <DropdownMenuItem destructive onSelect={() => void signOut().then(() => navigate(rider ? "/rider/login" : "/admin/login"))} data-cy="menu-signout">
                <LogOut /> Sign out
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </header>
        <main className="min-w-0 flex-1 p-4 sm:p-6 print:p-0">
          <Suspense fallback={<PageLoader />}>
            <Outlet />
          </Suspense>
        </main>
      </div>
      {/* Walks someone new to this device through turning on notifications (all three portals share this shell). */}
      <PushGuide />
    </div>
  )
}
