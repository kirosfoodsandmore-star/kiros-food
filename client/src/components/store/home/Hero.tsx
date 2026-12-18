// Storefront hero: the headline and calls to action above a full-width slider of the restaurant's real dishes.
// The slider moves on its own (slides glide across, the copy rises in, the photo settles), pauses while someone
// is looking at it (pointer, keyboard focus, a finger, or the pause button) and can be swiped, stepped with the
// arrows or jumped to from the progress dots. Everything is in the logo's greens.
import { ArrowRight, Bike, ChefHat, ChevronLeft, ChevronRight, Download, Leaf, MapPin, MessageCircle, Pause, Play, ShieldCheck } from "lucide-react"
import { Fragment, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode, type TouchEvent } from "react"
import { Link } from "react-router-dom"
import { Money } from "@/components/shared/Money"
import { InstallApp } from "@/components/store/InstallApp"
import { Button } from "@/components/ui/button"
import { useCountUp, usePrefersReducedMotion } from "@/hooks/useMotion"
import type { CurrencyFormat } from "@/lib/money"
import { storefrontExtras } from "@/lib/storefrontExtras"
import { cn, plural } from "@/lib/utils"
import type { StoreBranch, StoreItemCard } from "@/types/store.types"
import { BrandMark } from "../BrandMark"
import { FoodArt } from "../FoodArt"

interface HeroProps {
  slug: string
  name: string
  tagline: string | null
  logoUrl: string | null
  fmt: CurrencyFormat
  branches: StoreBranch[]
  branch: StoreBranch | undefined
  dishes: StoreItemCard[]
  /** True while the dishes are still on their way, so the stage holds its place instead of popping in. */
  loadingDishes?: boolean
  /** Total dishes on offer (the showcase only holds a few). */
  dishCount: number
  categoryName: (categoryId: string) => string | undefined
  /** Settings → "Show branches to customers". Off hides the branch status, the "Find a branch" button and the branch/city counts. */
  showBranches: boolean
  onFindBranch: () => void
}

/** How long each slide stays before the next one glides in. */
const SLIDE_MS = 5500
/** One fixed height per breakpoint: every slide fills it, so the page never jumps as the slider moves. */
const STAGE_HEIGHT = "h-[39rem] sm:h-[37rem] lg:h-[28rem]"

const stagger = (i: number) => ({ "--i": i }) as CSSProperties

/** "Two kitchens, one bag: café classics and bubble tea." → highlight what follows the colon (else the last two words). */
function splitHeadline(text: string): Array<{ word: string; highlight: boolean }> {
  const colon = text.indexOf(":")
  const words = text.split(/\s+/).filter(Boolean)
  if (colon > 0 && colon < text.length - 1) {
    const lead = text.slice(0, colon + 1).split(/\s+/).filter(Boolean)
    return words.map((word, i) => ({ word, highlight: i >= lead.length }))
  }
  return words.map((word, i) => ({ word, highlight: words.length > 3 && i >= words.length - 2 }))
}

/** The badge's scalloped edge as one closed path in a 100×100 box: round bumps with sharp valleys between them. */
const SCALLOP = (() => {
  const bumps = 22
  const steps = 660
  let d = ""
  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * Math.PI * 2
    const r = 42 + 6 * Math.abs(Math.sin((bumps * t) / 2))
    d += `${i ? "L" : "M"}${(50 + r * Math.cos(t)).toFixed(2)} ${(50 + r * Math.sin(t)).toFixed(2)}`
  }
  return `${d}Z`
})()

export function Hero({ slug, name, tagline, logoUrl, fmt, branches, branch, dishes, loadingDishes = false, dishCount, categoryName, showBranches, onFindBranch }: HeroProps) {
  const headline = tagline || "Fresh from the farm, straight to you."
  const words = splitHeadline(headline)
  const copy = storefrontExtras(slug).home
  const hasBadge = Boolean(storefrontExtras(slug).brand)
  const openCount = branches.filter((b) => b.isOpen).length
  const cities = new Set(branches.map((b) => b.city)).size
  // Above the fold: count up as soon as the data is in.
  const nBranches = useCountUp(branches.length, branches.length > 0)
  const nCities = useCountUp(cities, cities > 0)
  const nDishes = useCountUp(dishCount, dishCount > 0)

  const status = !showBranches
    ? null
    : branch
    ? branch.isOpen
      ? { live: true, text: <>Open now at <b className="font-semibold">{branch.name}</b>{branch.closesAt ? ` · till ${branch.closesAt}` : ""}</> }
      : { live: false, text: <><b className="font-semibold">{branch.name}</b> is closed{branch.nextOpenAt ? ` · opens ${new Date(branch.nextOpenAt).toLocaleString([], { weekday: "short", hour: "2-digit", minute: "2-digit" })}` : ""} · schedule ahead</> }
    : branches.length > 0
      ? { live: openCount > 0, text: <>{openCount} of {plural(branches.length, "branch", "branches")} open right now</> }
      : null

  const stats: Array<[number, string]> = [
    ...(showBranches
      ? ([
          [nBranches, branches.length === 1 ? "branch" : "branches"],
          [nCities, cities === 1 ? "city" : "cities"],
        ] as Array<[number, string]>)
      : []),
    [nDishes, dishCount === 1 ? "menu item" : "menu items"],
  ]
  const hasStats = showBranches ? branches.length > 0 : dishCount > 0

  const ghostBtn = "h-14 rounded-full border-primary/25 bg-white/70 px-7 text-base text-foreground backdrop-blur hover:bg-white dark:border-white/20 dark:bg-white/5 dark:text-ink-foreground dark:hover:bg-white/15"

  return (
    <section className="grain hero-bright relative isolate -mt-6 ml-[calc(50%-50vw)] w-screen overflow-clip bg-gradient-to-br from-[#f7fcf3] via-[#e8f5e3] to-[#d4ebd1] text-foreground dark:bg-none dark:bg-ink dark:text-ink-foreground" data-cy="home-hero">
      {/* Backdrop: soft drifting greens, a fine grid, and a fade into the page below. */}
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
        <div className="animate-aurora absolute -left-[10%] -top-[30%] aspect-square w-[60%] rounded-full bg-primary/20 blur-[90px] dark:bg-primary/40" />
        <div className="animate-aurora absolute -right-[15%] top-[10%] aspect-square w-[50%] rounded-full bg-accent/30 blur-[100px] [animation-delay:-6s] [animation-duration:22s] dark:bg-accent/25" />
        <div className="animate-aurora absolute -bottom-[35%] left-[30%] aspect-square w-[45%] rounded-full bg-emerald/20 blur-[100px] [animation-delay:-12s] [animation-duration:26s] dark:bg-emerald/20" />
        <div className="light-grid absolute inset-0 dark:hidden" />
        <div className="ink-grid absolute inset-0 hidden dark:block" />
        <div className="absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-background to-transparent dark:from-ink" />
      </div>

      <div className="relative mx-auto max-w-6xl px-4 pb-24 pt-8 sm:pt-12 lg:pb-32 lg:pt-14">
        {/* Masthead: the promise on the left, what to do about it on the right. */}
        <div className="grid grid-cols-1 items-end gap-6 lg:grid-cols-[1.3fr_1fr] lg:gap-14">
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-3">
              {hasBadge || logoUrl ? <BrandMark className={hasBadge ? "size-14" : "size-11"} /> : null}
              {hasBadge ? <span className="sr-only">{name}</span> : <span className="text-xs font-semibold uppercase tracking-[0.25em] text-foreground/60 dark:text-ink-foreground/70">{name}</span>}
              {status ? (
                <button type="button" onClick={onFindBranch} className="group inline-flex max-w-full items-center gap-2.5 rounded-full border border-primary/15 bg-white/80 py-1.5 pl-3 pr-4 text-sm text-foreground/90 shadow-sm backdrop-blur transition hover:bg-white dark:border-white/15 dark:bg-white/[0.07] dark:text-ink-foreground/90 dark:shadow-none dark:hover:bg-white/[0.12]" data-cy="hero-status">
                  <span className="relative flex size-2.5 shrink-0">
                    {status.live ? <span className="absolute inline-flex size-full animate-ping rounded-full bg-success opacity-75" /> : null}
                    <span className={cn("relative inline-flex size-2.5 rounded-full", status.live ? "bg-success" : "bg-muted-foreground/60")} />
                  </span>
                  <span className="truncate">{status.text}</span>
                  <ArrowRight className="size-3.5 shrink-0 opacity-60 transition group-hover:translate-x-0.5" />
                </button>
              ) : null}
            </div>

            {copy?.businessName ? <p className="text-xs font-semibold uppercase tracking-[0.25em] text-primary dark:text-mint" data-cy="hero-business">{copy.businessName}</p> : null}

            <h1 className={cn(headline.length > 48 ? "text-[clamp(2.1rem,4.6vw,3.6rem)]" : "text-[clamp(2.4rem,6vw,4.5rem)]", "font-display font-semibold leading-[1.05] tracking-tight")} aria-label={headline}>
              {words.map((w, i) => (
                <Fragment key={i}>
                  <span className="hero-word" aria-hidden>
                    <span style={stagger(i)}>
                      {w.highlight ? <span className="animate-gradient-pan bg-gradient-to-r from-primary via-accent to-primary bg-clip-text text-transparent dark:from-accent dark:via-mint dark:to-accent">{w.word}</span> : w.word}
                    </span>
                  </span>{" "}
                </Fragment>
              ))}
            </h1>
          </div>

          <div className="space-y-6">
            <p className="max-w-lg text-base leading-relaxed text-foreground/70 sm:text-lg dark:text-ink-foreground/75">
              {showBranches
                ? (copy?.heroIntro ?? "Order for delivery or pickup from the branch nearest you. Choose your dishes and extras, then follow your order live from our kitchen to your door.")
                : (copy?.heroIntroNoBranches ?? "Order for delivery or pickup. Choose your dishes and extras, then follow your order live from our kitchen to your door.")}
            </p>
            {copy?.promise || copy?.certification ? (
              <div className="space-y-2.5 text-base font-semibold text-primary dark:text-mint">
                {copy.promise ? (
                  <p className="flex items-center gap-2.5" data-cy="hero-promise">
                    <span className="grid size-8 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground dark:bg-accent dark:text-accent-foreground"><Leaf className="size-4" /></span>
                    {copy.promise}
                  </p>
                ) : null}
                {copy.certification ? (
                  <p className="flex items-center gap-2.5" data-cy="hero-certified">
                    <span className="grid size-8 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground dark:bg-accent dark:text-accent-foreground"><ShieldCheck className="size-4" /></span>
                    {copy.certification}
                  </p>
                ) : null}
              </div>
            ) : null}
            <div className="flex flex-wrap gap-3">
              <Button variant="accent" size="lg" className="btn-shine h-14 rounded-full px-8 text-base shadow-[0_10px_40px_-10px_var(--accent)] transition hover:-translate-y-0.5" asChild data-cy="hero-order">
                <Link to={`/${slug}/menu`}>
                  Place your order <ArrowRight className="transition group-hover:translate-x-0.5" />
                </Link>
              </Button>
              {showBranches ? (
                <Button size="lg" variant="outline" className={ghostBtn} onClick={onFindBranch} data-cy="hero-branches">
                  <MapPin /> Find a branch
                </Button>
              ) : null}
              <InstallApp>
                {(install) => (
                  <Button size="lg" variant="outline" className={ghostBtn} onClick={install} data-cy="hero-install">
                    <Download /> Get the app
                  </Button>
                )}
              </InstallApp>
            </div>
          </div>
        </div>

        {/* The slider. */}
        <div className="relative mt-8 lg:mt-10">
          {dishes.length > 0 ? (
            <HeroSlider slug={slug} fmt={fmt} dishes={dishes} categoryName={categoryName} />
          ) : loadingDishes ? (
            <div className={cn("animate-pulse rounded-[2rem] bg-primary/10 dark:bg-white/5", STAGE_HEIGHT)} aria-hidden />
          ) : showBranches && !branch ? (
            <EmptyStage onFindBranch={onFindBranch} />
          ) : null}
        </div>

        {/* What you get, and the numbers behind it. */}
        <div className="mt-8 flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          <ul className="flex flex-wrap gap-2.5">
            {([[Bike, "Delivery or pickup"], [ChefHat, "Live order tracking"], [MessageCircle, "Chat with our team"]] as const).map(([Icon, label]) => (
              <li key={label} className="inline-flex items-center gap-2 rounded-full border border-primary/15 bg-white/70 py-1.5 pl-2 pr-4 text-sm font-medium text-foreground/80 backdrop-blur dark:border-white/15 dark:bg-white/[0.06] dark:text-ink-foreground/85">
                <span className="grid size-7 place-items-center rounded-full bg-primary text-primary-foreground"><Icon className="size-3.5" /></span>
                {label}
              </li>
            ))}
          </ul>
          {hasStats ? (
            <dl className="flex gap-8">
              {stats.map(([n, label]) => (
                <div key={label}>
                  <dt className="sr-only">{label}</dt>
                  <dd className="font-display text-3xl font-semibold tabular-nums text-primary sm:text-4xl dark:text-accent">{n}</dd>
                  <dd className="text-xs uppercase tracking-wider text-foreground/55 dark:text-ink-foreground/60">{label}</dd>
                </div>
              ))}
            </dl>
          ) : null}
        </div>
      </div>
    </section>
  )
}

/** The dark forest panel every slide sits on: brand greens, a soft glow and a dotted texture.
 *  `overflow-clip`, not `hidden`: the parked slides spill out of the box, and a hidden-overflow box can still be
 *  scrolled (by focus, find-in-page or scroll-into-view), which would drag the slider out of alignment. */
function StagePanel({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div className={cn("relative isolate overflow-clip rounded-[2rem] bg-gradient-to-br from-ink via-[#144a2b] to-primary text-ink-foreground shadow-[0_30px_70px_-30px_rgb(14_42_26/0.65)] ring-1 ring-black/5 dark:ring-white/10", className)}>
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
        <div className="absolute inset-0 bg-[radial-gradient(55%_75%_at_18%_30%,rgb(78_162_84/0.38),transparent)]" />
        <div className="food-art-dots absolute inset-0 opacity-25" />
      </div>
      {children}
    </div>
  )
}

/** Shown when there are no dishes to feature (no branch chosen yet), so the hero still has a clear next step. */
function EmptyStage({ onFindBranch }: { onFindBranch: () => void }) {
  return (
    <StagePanel className={cn("flex flex-col items-start justify-center gap-4 p-8 sm:p-12", "h-72")}>
      <p className="text-xs font-semibold uppercase tracking-[0.25em] text-mint">Fresh today</p>
      <h2 className="max-w-md font-display text-3xl font-semibold leading-tight sm:text-4xl">Pick your branch to see what's fresh today.</h2>
      <Button variant="accent" size="lg" className="rounded-full" onClick={onFindBranch}><MapPin /> Find a branch</Button>
    </StagePanel>
  )
}

function HeroSlider({ slug, fmt, dishes, categoryName }: { slug: string; fmt: CurrencyFormat; dishes: StoreItemCard[]; categoryName: (id: string) => string | undefined }) {
  const reduced = usePrefersReducedMotion()
  const n = dishes.length
  // Two slides would swap places instead of gliding past each other, so a pair is doubled.
  const slides = n === 2 ? [...dishes, ...dishes] : dishes
  const count = slides.length
  const [move, setMove] = useState({ from: 0, to: 0 })
  const [hover, setHover] = useState(false)
  const [focus, setFocus] = useState(false)
  const [touching, setTouching] = useState(false)
  const [userPaused, setUserPaused] = useState(false)
  const touchX = useRef(0)

  const index = Math.min(move.to, count - 1)
  const from = Math.min(move.from, count - 1)
  const multi = n > 1
  const playing = multi && !reduced && !userPaused
  const running = playing && !hover && !focus && !touching

  const wrap = (i: number) => ((i % count) + count) % count
  const step = (by: 1 | -1) => setMove((m) => ({ from: Math.min(m.to, count - 1), to: wrap(m.to + by) }))
  const jumpTo = (i: number) => setMove((m) => ({ from: Math.min(m.to, count - 1), to: i }))
  const next = () => step(1)
  const prev = () => step(-1)

  /** Where a slide sits relative to the active one: 0 on stage, ±1 waiting at the edges, the rest parked out of sight. */
  const half = Math.floor(count / 2)
  const offset = (i: number, active: number) => ((((i - active + half) % count) + count) % count) - half

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "ArrowRight") next()
    else if (e.key === "ArrowLeft") prev()
    else return
    e.preventDefault()
  }
  const onTouchStart = (e: TouchEvent) => {
    touchX.current = e.touches[0].clientX
    setTouching(true)
  }
  const onTouchEnd = (e: TouchEvent) => {
    setTouching(false)
    const dx = e.changedTouches[0].clientX - touchX.current
    if (multi && Math.abs(dx) > 45) (dx < 0 ? next : prev)()
  }

  const arrowCls = "grid size-11 place-items-center rounded-full border border-white/25 bg-white/10 text-white backdrop-blur transition hover:bg-white/25 focus-visible:ring-mint focus-visible:ring-offset-0"

  return (
    <div
      role="region"
      aria-roledescription="carousel"
      aria-label="Fresh from our kitchen"
      className="relative"
      onPointerEnter={(e) => e.pointerType === "mouse" && setHover(true)}
      onPointerLeave={() => setHover(false)}
      onFocus={(e) => (e.target as HTMLElement).matches(":focus-visible") && setFocus(true)}
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setFocus(false)}
      onKeyDown={onKeyDown}
      data-cy="hero-slider"
    >
      <StagePanel className={cn("touch-pan-y", STAGE_HEIGHT)}>
        <div className="absolute inset-0" aria-live={playing ? "off" : "polite"} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd} onTouchCancel={() => setTouching(false)}>
          {slides.map((d, i) => {
            const active = i === index
            const off = offset(i, index)
            // A slide that crosses more than one place (parking behind the line, or a jump by dot) must not be seen travelling.
            const snap = Math.abs(off - offset(i, from)) > 1
            const category = categoryName(d.categoryId) ?? "Signature"
            const to = `/${slug}/item/${d.id}`
            return (
              <div
                key={`${d.id}-${i}`}
                className="hero-slide absolute inset-0 flex flex-col-reverse will-change-transform lg:flex-row"
                style={{ transform: `translate3d(${off * 100}%, 0, 0)` }}
                data-active={active ? "" : undefined}
                data-jump={snap ? "" : undefined}
                role="group"
                aria-roledescription="slide"
                aria-label={`${(i % n) + 1} of ${n}`}
                aria-hidden={!active}
                inert={!active}
                data-cy="hero-slide"
              >
                {/* Copy */}
                <div className="relative flex min-h-0 flex-1 flex-col justify-center gap-3 px-6 pb-24 pt-5 sm:px-10 lg:px-12 lg:pb-24 lg:pt-8">
                  <div className="slide-rise flex flex-wrap items-center gap-2" style={stagger(0)}>
                    <span className="rounded-full bg-white/10 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-mint ring-1 ring-inset ring-white/15">{category}</span>
                    {d.isFeatured ? <span className="rounded-full bg-accent px-3 py-1 text-xs font-semibold text-accent-foreground">★ Crowd favourite</span> : null}
                  </div>
                  <h2 className="slide-rise line-clamp-2 font-display text-[1.75rem] font-semibold leading-[1.1] tracking-tight sm:text-4xl lg:text-[2.6rem]" style={stagger(1)}>
                    <Link to={to} className="rounded-md outline-offset-4 hover:text-mint" data-cy="hero-dish">{d.name}</Link>
                  </h2>
                  {d.description ? <p className="slide-rise line-clamp-2 max-w-md text-sm leading-relaxed text-ink-foreground/75 sm:text-base" style={stagger(2)}>{d.description}</p> : null}
                  <div className="slide-rise flex flex-wrap items-center gap-x-4 gap-y-2" style={stagger(3)}>
                    <span className="flex items-baseline gap-1.5">
                      {d.hasPricedVariants ? <span className="text-sm text-ink-foreground/65">From</span> : null}
                      <Money value={d.fromPrice} fmt={fmt} className="font-display text-2xl font-semibold text-mint sm:text-3xl" />
                    </span>
                    {d.optionGroupCount > 0 ? <span className="rounded-full bg-white/10 px-2.5 py-1 text-xs font-medium text-ink-foreground/85">{plural(d.optionGroupCount, "choice")} to make it yours</span> : null}
                  </div>
                  <div className="slide-rise flex flex-wrap gap-2.5 pt-1" style={stagger(4)}>
                    <Button variant="accent" size="lg" className="btn-shine h-12 rounded-full px-7 text-base" asChild>
                      <Link to={to}>Order now <ArrowRight /></Link>
                    </Button>
                    <Button size="lg" variant="outline" className="hidden h-12 rounded-full border-white/25 bg-white/10 px-6 text-base text-white backdrop-blur hover:bg-white/20 hover:text-white sm:inline-flex" asChild>
                      <Link to={`/${slug}/menu`}>Full menu</Link>
                    </Button>
                  </div>
                </div>

                {/* Picture: the whole thing is a link (the name above is the one screen readers and the keyboard use). */}
                <Link to={to} aria-hidden tabIndex={-1} className="group relative block h-52 shrink-0 overflow-hidden rounded-b-[2.5rem] sm:h-64 lg:h-auto lg:w-[52%] lg:rounded-b-none lg:rounded-l-[7rem]">
                  <div className="slide-settle absolute inset-0">
                    <FoodArt name={d.name} hint={category} imageUrl={d.imageUrl} loading={i === 0 ? "eager" : "lazy"} iconClassName="size-[34%]" className="transition duration-700 group-hover:scale-105" />
                  </div>
                  <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/25 via-transparent to-transparent lg:bg-gradient-to-r lg:from-black/20" />
                </Link>
              </div>
            )
          })}
        </div>

        {multi ? (
          <div className="absolute bottom-5 left-6 z-20 flex items-center gap-3 sm:left-10 lg:bottom-8 lg:left-12">
            <button type="button" onClick={prev} aria-label="Previous dish" className={arrowCls} data-cy="hero-prev"><ChevronLeft className="size-5" /></button>
            <button type="button" onClick={next} aria-label="Next dish" className={arrowCls} data-cy="hero-next"><ChevronRight className="size-5" /></button>
            <div className="flex items-center" role="group" aria-label="Choose a dish">
              {dishes.map((d, i) => {
                const current = i === index % n
                return (
                  <button key={d.id} type="button" onClick={() => (current ? undefined : jumpTo(i))} aria-label={`Show ${d.name}`} aria-current={current} className="group/dot flex h-11 items-center px-[3px]">
                    <span className={cn("relative block h-1.5 overflow-hidden rounded-full bg-white/25 transition-all duration-500 group-hover/dot:bg-white/45", current ? "w-9 sm:w-12" : "w-3.5 sm:w-4")}>
                      {current ? (
                        playing ? (
                          <span
                            key={index}
                            className="slider-progress absolute inset-0 rounded-full bg-accent"
                            style={{ "--slide-ms": `${SLIDE_MS}ms`, animationPlayState: running ? "running" : "paused" } as CSSProperties}
                            onAnimationEnd={(e) => e.animationName === "kiros-fill" && next()}
                          />
                        ) : (
                          <span className="absolute inset-0 rounded-full bg-accent" />
                        )
                      ) : null}
                    </span>
                  </button>
                )
              })}
            </div>
            {!reduced ? (
              <button type="button" onClick={() => setUserPaused((p) => !p)} aria-label={userPaused ? "Play the slideshow" : "Pause the slideshow"} className="grid size-9 place-items-center rounded-full text-white/80 transition hover:bg-white/15 hover:text-white focus-visible:ring-mint focus-visible:ring-offset-0" data-cy="hero-pause">
                {userPaused ? <Play className="size-4" /> : <Pause className="size-4" />}
              </button>
            ) : null}
          </div>
        ) : null}
      </StagePanel>

      <Sticker className="absolute -top-9 right-1 z-30 hidden size-28 sm:grid lg:-right-7 lg:-top-11 lg:size-32" />
    </div>
  )
}

/** A scalloped leaf-green seal that turns slowly on the slider's corner: the badge's edge and its "Fresh, Premium, Organic Quality" line. */
function Sticker({ className }: { className?: string }) {
  return (
    <div aria-hidden className={cn("pointer-events-none place-items-center drop-shadow-[0_10px_20px_rgb(14_42_26/0.35)]", className)}>
      <svg viewBox="0 0 100 100" className="spin-slow col-start-1 row-start-1 size-full overflow-visible">
        <defs>
          <path id="kiros-seal-ring" d="M50 50m-31 0a31 31 0 1 1 62 0a31 31 0 1 1-62 0" />
        </defs>
        <path d={SCALLOP} className="fill-accent" />
        <circle cx="50" cy="50" r="22" className="fill-ink" />
        <text className="fill-accent-foreground font-display" fontSize="7.4" fontWeight="700">
          <textPath href="#kiros-seal-ring" textLength="190" lengthAdjust="spacing">FRESH · PREMIUM · ORGANIC QUALITY ·</textPath>
        </text>
      </svg>
      {/* `relative` puts the leaf above the turning seal: a transformed (animated) element otherwise paints over it. */}
      <Leaf className="relative col-start-1 row-start-1 size-[26%] text-mint" strokeWidth={1.8} />
    </div>
  )
}
