// Company details the storefront shows that Admin → Settings can't store yet: Settings holds one email,
// no opening hours and no footer links. Name, phone, address, tagline, email and social links still come
// from Settings (the API); only these extras live here, keyed by the restaurant's slug. To add another
// restaurant, add an entry; when Settings gains these fields, delete this file and read them from the API.

// The Kiros Foods badge (from the final logo PDF): a round badge, transparent outside its scalloped edge.
import brandMark from "@/assets/brand/kiros-mark.png"

export interface FooterLink {
  label: string
  /** An in-app path ("/{slug}/faq" style, filled in by the footer) or a full URL. */
  href: string
  external?: boolean
}

export interface AboutContent {
  /** The page's headline: plain words, then the part shown in the green highlight. */
  headline: { lead: string; highlight: string }
  /** A certification or award shown as a badge under the headline. */
  badge?: string
  /** The heading above the story. */
  heading: string
  paragraphs: string[]
  quote: string
  reasons: Array<{ title: string; text: string; icon: "natural" | "fresh" | "farm" | "quality" | "certified" | "delivery" }>
  /** The line under "Get in touch" at the bottom of the page. */
  contactIntro?: string
}

/** Home-page copy. Each field falls back to generic restaurant wording when left out. */
export interface HomeContent {
  /** The business's full name, as a line above the hero headline and in the footer (the badge itself says only "Kiros Foods"). */
  businessName?: string
  /** A one-line promise about the product, shown with the hero buttons and in the footer. */
  promise?: string
  /** A certification, shown under the promise in the hero. */
  certification?: string
  /** The banner above the footer: headline (plain words, then the green highlight) and the line under it. When a branch is picked, "Ordering from <branch>." follows the line. */
  footerCta?: { lead: string; highlight: string; text: string }
  /** The paragraph under the hero headline. */
  heroIntro?: string
  /** The same paragraph without any mention of branches; used while Settings → "Show branches to customers" is off. */
  heroIntroNoBranches?: string
  /** The two-line chat shown floating beside the hero dish: [customer, team]. */
  heroChat?: [string, string]
  /** "How it works", step 1 for a restaurant with its own build-your-own flow: it leads the steps, then comes where to order from (or "Place your order") and live tracking. Without it the steps run branch, "Make it yours", tracking. */
  buildStep?: { title: string; text: string }
  /** "How it works", step 2 ("Make it yours"), when there is no `buildStep`. */
  makeItYours?: string
  /** The intro under the "Build your own" heading. */
  buildYourOwnIntro?: string
}

export interface StorefrontExtras {
  /** The name the storefront shows (footer, page titles, copyright), whatever the restaurant is called in Admin → Settings. Emails and the admin portal still use the Settings name. */
  displayName?: string
  /** Logo artwork: the round badge (transparent outside the scalloped edge, so it sits on light and dark surfaces). It stands alone, without the name beside it. */
  brand?: { mark: string }
  /** Content for the About page. Without it, the page and its links are not shown. */
  about?: AboutContent
  home?: HomeContent
  salesEmail?: string
  /** One line per period, e.g. "Mon–Sat: 8:30am–7:30pm". */
  hours?: string[]
  deliveryNotice?: string
  /** Social links Settings has no field for (it stores Instagram, Facebook, Twitter, TikTok and WhatsApp). */
  socialLinks?: Record<string, string>
  /** Company pages that live on the main website (shown in the footer's link list). */
  companyLinks?: FooterLink[]
  /** Policy links for restaurants whose policies live elsewhere (a full URL each). Ignored when `legal` is set. */
  legalLinks?: FooterLink[]
  /** The restaurant has its own Privacy Policy, Delivery Policy and Terms pages inside the app (pages/store/legalContent). */
  legal?: boolean
}

/** The client's own statement of their food-safety certification; keep the wording as they gave it. */
const KIROS_CERTIFICATION = "ISO 22000:2018 & HACCP Certified"

/** The paragraph under the hero headline (the client's own wording). */
const KIROS_HERO_INTRO = "Your number one juice and salad bar for fresh, natural juices, smoothies, yogurt, chia pudding, and healthy salads from premium quality organic farm products."

// From "KIROS FAQ Content.docx" (copied from kiros.ng). Sunday is written "12:30am" on the website, which the
// document flags as a probable typo; it is shown as 12:30pm here.
const KIROS_FOODS: StorefrontExtras = {
  displayName: "Kiros Foods",
  brand: { mark: brandMark },
  // From "KIROS FarmShop — Menu Ordering User Stories.md": the shop menu is salads (build your own or a signature
  // salad), fruit salads, shawarma, wraps and sandwiches, smoothies, parfait, overnight oats and chia pudding, and juices.
  home: {
    businessName: "Kiros Juice and Salad Bar",
    promise: "100% Natural and No Additives",
    certification: `Kiros Foods is ${KIROS_CERTIFICATION}`,
    footerCta: { lead: "Come tasty and", highlight: "leave refreshed", text: "Fresh juices, smoothies, salads and organic farm produce. 100% Natural and No Additives." },
    // Says nothing about branches, so the same line serves while Settings → "Show branches to customers" is off.
    heroIntro: KIROS_HERO_INTRO,
    heroIntroNoBranches: KIROS_HERO_INTRO,
    heroChat: ["Dressing on the side, please?", "Of course! Packing your salad now."],
    buildStep: { title: "Build your salad", text: "Choose a base, up to 10 fillings, 2 cravings and a dressing. Want protein? Go for the protein salad: 4 cravings and your pick of protein. The price updates as you go." },
    buildYourOwnIntro: "Start with a base, add up to 10 fillings, pick 2 cravings and finish with a dressing. Want protein? The protein salad takes 4 cravings plus a protein of your choice. Watch the price update as you build.",
  },
  salesEmail: "sales@kiros.ng",
  hours: ["Mon–Sat: 8:30am–7:30pm", "Sun: 12:30pm–4:30pm"],
  deliveryNotice: "Please supply a correct and verifiable address for delivery.",
  // The footer's YouTube icon on kiros.ng points at a placeholder; this is the channel the Contact Us page uses.
  socialLinks: { youtube: "https://youtube.com/kirosfarmshop" },
  about: {
    headline: { lead: "Fresh and natural,", highlight: "made for you." },
    badge: KIROS_CERTIFICATION,
    heading: "Welcome to Kiros Juice and Salad Bar",
    paragraphs: [
      "Kiros Juice and Salad Bar is your number one juice bar for fresh, natural juices, smoothies, yogurt and healthy salads. Everything we make is 100% Natural and No Additives.",
      "Alongside our kitchen, we sell premium-quality organic farm products, so you can stock up on good food as well as enjoy it today.",
      "Kiros Foods is ISO 22000:2018 & HACCP certified, so you can order with confidence.",
      "Order for delivery or pickup, and follow your order live from our kitchen to your door.",
    ],
    quote: "100% Natural and No Additives.",
    // Written from the client's wording and the FAQ ("we don't store items for more than 24 hours", the delivery team).
    // The website's other items (Overall Healthy, Environmental Safety, Antioxidant Capacity, Good For Arteries) are
    // health/safety claims with no text of their own: add them here once they can be backed up.
    reasons: [
      { title: "100% Natural and No Additives", icon: "natural", text: "That's our promise on every juice, smoothie, yogurt and salad we make." },
      { title: "Always fresh", icon: "fresh", text: "Our products are kept in the best condition to make sure they're always fresh. We don't store items for more than 24 hours." },
      { title: "Certified for food safety", icon: "certified", text: "Kiros Foods is ISO 22000:2018 & HACCP certified." },
      { title: "Delivered by our own team", icon: "delivery", text: "Our dedicated delivery team and dispatch riders make sure your order reaches you quickly and accurately." },
    ],
    contactIntro: "Get in touch today for your fresh juices, smoothies and salads.",
  },
  companyLinks: [
    { label: "Delivery", href: "https://kiros.ng/delivery", external: true },
  ],
  legal: true,
}

const BY_SLUG: Record<string, StorefrontExtras> = {
  kiros: KIROS_FOODS,
}

export function storefrontExtras(slug: string): StorefrontExtras {
  return BY_SLUG[slug] ?? {}
}

/** The policy links in the footer's bottom bar: the in-app pages when the restaurant has them, otherwise its own links. */
export function storeLegalLinks(slug: string): FooterLink[] {
  const extras = storefrontExtras(slug)
  if (!extras.legal) return extras.legalLinks ?? []
  return [
    { label: "Privacy Policy", href: `/${slug}/privacy-policy` },
    { label: "Delivery Policy", href: `/${slug}/delivery-policy` },
    { label: "Terms & Conditions", href: `/${slug}/terms` },
  ]
}

/** The main site links, in the same order everywhere (header, side menu, footer). */
export function storeNavLinks(slug: string): FooterLink[] {
  const extras = storefrontExtras(slug)
  const company = extras.companyLinks ?? []
  const pick = (label: string) => company.filter((l) => l.label === label)
  return [
    { label: "Home", href: `/${slug}` },
    { label: "Menu", href: `/${slug}/menu` },
    ...(extras.about ? [{ label: "About us", href: `/${slug}/about` }] : []),
    ...pick("Delivery"),
    { label: "FAQ", href: `/${slug}/faq` },
    { label: "Contact us", href: `/${slug}/contact` },
  ]
}
