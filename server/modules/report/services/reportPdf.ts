// Executive PDF report generator (Daily, Weekly, Monthly, or Custom) built with PDFKit and bundled DejaVu Sans
// Unicode fonts (so ₦ and mathematical symbols render crisply on any OS / Linux container).
import fs from "node:fs";
import path from "node:path";
import PDFDocument from "pdfkit";
import { formatMoney } from "../../../shared/utils/money";
import type { ReportPeriod } from "../validators/report.schema";
import type { SalesReportRow, SalesReportTotals } from "./report.service";

export const PDF_MIME = "application/pdf";

const FONT_REGULAR = require.resolve("dejavu-fonts-ttf/ttf/DejaVuSans.ttf");
const FONT_BOLD = require.resolve("dejavu-fonts-ttf/ttf/DejaVuSans-Bold.ttf");
const FONT_ITALIC = require.resolve("dejavu-fonts-ttf/ttf/DejaVuSans-Oblique.ttf");

let cachedBundledLogo: Buffer | null | undefined;
function loadBundledLogo(): Buffer | null {
  if (cachedBundledLogo !== undefined) return cachedBundledLogo;
  const candidates = [
    path.resolve(__dirname, "../../../assets/app-icon-512.png"),
    path.resolve(process.cwd(), "assets/app-icon-512.png"),
    path.resolve(process.cwd(), "../client/public/app-icon-512.png"),
  ];
  for (const p of candidates) {
    try {
      if (fs.existsSync(p)) {
        const buf = fs.readFileSync(p);
        if (isSupportedImage(buf)) {
          cachedBundledLogo = buf;
          return buf;
        }
      }
    } catch {
      // try next path
    }
  }
  cachedBundledLogo = null;
  return null;
}

// Palette — refined executive emerald + slate + warm amber accent for counter sales.
const C = {
  brand: "#1F6F5C",
  brandDark: "#144B3E",
  brandSoft: "#EEF6F3",
  brandBorder: "#CFE4DC",
  amber: "#D97706",
  amberSoft: "#FEF3C7",
  ink: "#0F172A",
  slate: "#334155",
  muted: "#64748B",
  border: "#E2E8F0",
  surface: "#F8FAFC",
  white: "#FFFFFF",
  good: "#15803D",
  goodBg: "#DCFCE7",
  bad: "#B91C1C",
  badBg: "#FEE2E2",
  warn: "#B45309",
  warnBg: "#FEF3C7",
};

const PAGE_W = 595.28; // A4 portrait
const PAGE_H = 841.89;
const M = 38;
const CW = PAGE_W - M * 2;
const FOOTER_Y = PAGE_H - 28;
const BOTTOM_LIMIT = PAGE_H - 52;

export interface PdfPaymentRow {
  label: string;
  channel: "Online" | "Counter";
  count: number;
  revenue: number;
}

export interface PdfFinanceSummary {
  revenue: number;
  costOfSales: number;
  grossProfit: number;
  grossMargin: number | null;
  operating: number;
  operatingProfit: number;
  operatingMargin: number | null;
  capex: number;
  netCashFlow: number;
  cashPosition: number;
  foodCostRatio: number | null;
  labourRatio: number | null;
  primeCostRatio: number | null;
  expenses: Array<{ label: string; groupLabel: string; amount: number; share: number | null }>;
  insights: Array<{ tone: string; title: string; detail: string }>;
}

export interface ExecutivePdfInput {
  period: ReportPeriod;
  periodTitle: string;
  periodLabel: string;
  comparisonLabel: string;
  from: string;
  to: string;
  timezone: string;
  generatedAt: string;
  generatedBy: string;
  note?: string | null;
  restaurant: {
    name: string;
    legalName: string | null;
    address: string | null;
    phone: string | null;
    email: string | null;
    logoUrl: string | null;
    currencySymbol: string;
    currencyDecimals: number;
  };
  branchLabel: string;
  totals: SalesReportTotals;
  previous: SalesReportTotals;
  days: SalesReportRow[];
  hours: Array<{ hour: number; orders: number; revenue: number }>;
  items: SalesReportRow[];
  branches: SalesReportRow[];
  menus: SalesReportRow[];
  payments: PdfPaymentRow[];
  onlineSummary: { subtotal: number; deliveryFees: number; discounts: number };
  finance: PdfFinanceSummary | null;
}

function isSupportedImage(buf: Buffer): boolean {
  if (buf.length < 8) return false;
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return true;
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return true;
  return false;
}

/** Transforms Cloudinary URLs to crisp PNGs so WebP/AVIF logos embed cleanly in PDFKit. */
function logoFetchUrl(rawUrl: string): string {
  if (rawUrl.includes("res.cloudinary.com") && rawUrl.includes("/image/upload/")) {
    return rawUrl.replace("/image/upload/", "/image/upload/f_png,w_240,h_240,c_limit/");
  }
  return rawUrl;
}

async function fetchLogoBuffer(logoUrl: string | null): Promise<Buffer | null> {
  if (!logoUrl) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);
  try {
    const res = await fetch(logoFetchUrl(logoUrl), { signal: controller.signal });
    if (!res.ok) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    return isSupportedImage(buf) ? buf : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "K";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

function pctText(ratio: number | null, digits = 1): string {
  if (ratio === null || !Number.isFinite(ratio)) return "—";
  return `${(ratio * 100).toFixed(digits)}%`;
}

function deltaRatio(now: number, before: number): number | null {
  if (before === 0) return now > 0 ? 1 : null;
  return (now - before) / Math.abs(before);
}

function compactMoney(kobo: number, symbol: string): string {
  const naira = kobo / 100;
  const abs = Math.abs(naira);
  const sign = naira < 0 ? "−" : "";
  if (abs >= 1_000_000) return `${sign}${symbol}${(abs / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `${sign}${symbol}${(abs / 1_000).toFixed(abs >= 100_000 ? 0 : 1)}k`;
  return `${sign}${symbol}${Math.round(abs).toLocaleString("en-US")}`;
}

function formatShortDate(ymd: string): string {
  const [y, m, d] = ymd.split("-").map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  return dt.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
}

function formatFullDate(ymd: string): string {
  const [y, m, d] = ymd.split("-").map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  return dt.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

function hourLabel(h: number): string {
  const mod = h % 12 || 12;
  return `${mod}${h < 12 ? "a" : "p"}`;
}

function truncateText(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  return `${text.slice(0, Math.max(1, maxChars - 1))}…`;
}

/** Generate the full branded PDF report as a Buffer. */
export async function buildExecutiveReportPdf(input: ExecutivePdfInput): Promise<Buffer> {
  const bundledLogo = loadBundledLogo();
  const logoBuf = bundledLogo ?? (await fetchLogoBuffer(input.restaurant.logoUrl));
  const isBundledBadge = Boolean(bundledLogo);

  return new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({
      size: "A4",
      margins: { top: M, bottom: 14, left: M, right: M },
      bufferPages: true,
      autoFirstPage: true,
      info: {
        Title: `${input.restaurant.name} — ${input.periodTitle}`,
        Author: input.restaurant.name,
        Subject: `${input.periodTitle} (${input.periodLabel})`,
        Creator: "Kiros",
      },
    });

    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    doc.registerFont("Sans", FONT_REGULAR);
    doc.registerFont("SansBold", FONT_BOLD);
    doc.registerFont("SansItalic", FONT_ITALIC);

    const money = (kobo: number) => formatMoney(kobo, input.restaurant.currencySymbol, input.restaurant.currencyDecimals);
    const { totals: t, previous: prev } = input;
    const totalTx = t.orders + t.counterSales;
    const prevTx = prev.orders + prev.counterSales;

    let y = M;

    const addPage = () => {
      doc.addPage();
      y = M + 22; // leave breathing room for running header stamped at the end
    };

    const ensureSpace = (needed: number) => {
      if (y + needed > BOTTOM_LIMIT) addPage();
    };

    const drawSectionHeading = (title: string, subtitle?: string, minBodyHeight = 40) => {
      ensureSpace((subtitle ? 32 : 22) + minBodyHeight);
      doc.rect(M, y + 2, 3, 13).fill(C.brand);
      doc.font("SansBold").fontSize(11).fillColor(C.ink).text(title, M + 9, y, { width: CW - 10, lineBreak: false });
      y += 16;
      if (subtitle) {
        doc.font("Sans").fontSize(8).fillColor(C.muted).text(subtitle, M + 9, y, { width: CW - 10 });
        y = doc.y + 4;
      } else {
        y += 3;
      }
    };

    // ── 1. TOP ACCENT BAR & HEADER ───────────────────────────────────────────
    doc.rect(0, 0, PAGE_W, 6).fill(C.brand);

    const headerY = 22;
    const logoSize = 54;
    if (logoBuf) {
      try {
        if (isBundledBadge) {
          doc.image(logoBuf, M, headerY - 2, { fit: [logoSize, logoSize], align: "center", valign: "center" });
        } else {
          doc.roundedRect(M, headerY, logoSize, logoSize, 8).fillAndStroke(C.white, C.border);
          doc.image(logoBuf, M + 4, headerY + 4, { fit: [logoSize - 8, logoSize - 8], align: "center", valign: "center" });
        }
      } catch {
        drawMonogram(doc, M, headerY, logoSize, input.restaurant.name);
      }
    } else {
      drawMonogram(doc, M, headerY, logoSize, input.restaurant.name);
    }

    // Restaurant identity (left)
    const leftX = M + logoSize + 12;
    const leftW = CW * 0.54 - logoSize;
    doc.font("SansBold").fontSize(15).fillColor(C.ink).text(input.restaurant.name, leftX, headerY + 1, { width: leftW });
    const contactParts = [input.restaurant.address, input.restaurant.phone, input.restaurant.email].filter(Boolean);
    if (contactParts.length) {
      doc.font("Sans").fontSize(7.5).fillColor(C.muted).text(contactParts.join("  •  "), leftX, doc.y + 2, { width: leftW });
    }
    const branchPillY = Math.max(doc.y + 4, headerY + 34);
    const branchText = `Scope: ${input.branchLabel}`;
    doc.font("SansBold").fontSize(7.5);
    const pillW = Math.min(leftW, doc.widthOfString(branchText) + 14);
    doc.roundedRect(leftX, branchPillY, pillW, 15, 7).fill(C.brandSoft);
    doc.fillColor(C.brandDark).text(branchText, leftX + 7, branchPillY + 3.5, { width: pillW - 14, lineBreak: false });

    // Report badge & period (right)
    const rightW = CW * 0.44;
    const rightX = PAGE_W - M - rightW;
    const badgeLabel = input.periodTitle.toUpperCase();
    doc.font("SansBold").fontSize(8);
    const badgeW = doc.widthOfString(badgeLabel) + 18;
    doc.roundedRect(PAGE_W - M - badgeW, headerY, badgeW, 18, 9).fill(C.brand);
    doc.fillColor(C.white).text(badgeLabel, PAGE_W - M - badgeW, headerY + 4.5, { width: badgeW, align: "center", lineBreak: false });

    doc.font("SansBold").fontSize(11).fillColor(C.ink).text(input.periodLabel, rightX, headerY + 23, { width: rightW, align: "right" });
    doc.font("Sans").fontSize(7.5).fillColor(C.muted).text(`Compared with ${input.comparisonLabel}`, rightX, doc.y + 2, { width: rightW, align: "right" });
    doc.text(`Generated ${input.generatedAt} by ${input.generatedBy}`, rightX, doc.y + 1.5, { width: rightW, align: "right" });

    y = Math.max(branchPillY + 20, doc.y + 10);

    if (input.note?.trim()) {
      doc.roundedRect(M, y, CW, 20, 4).fillAndStroke(C.surface, C.border);
      doc.font("SansItalic").fontSize(8).fillColor(C.slate).text(`Note: ${input.note.trim()}`, M + 8, y + 5.5, { width: CW - 16, lineBreak: false });
      y += 26;
    }

    doc.moveTo(M, y).lineTo(PAGE_W - M, y).lineWidth(0.8).strokeColor(C.border).stroke();
    y += 12;

    // ── 2. EXECUTIVE KPI CARDS (4 columns) ───────────────────────────────────
    const gap = 8;
    const cardW = (CW - gap * 3) / 4;
    const cardH = 68;
    const revDelta = deltaRatio(t.revenue, prev.revenue);
    const onlineDelta = deltaRatio(t.onlineRevenue, prev.onlineRevenue);
    const counterDelta = deltaRatio(t.counterRevenue, prev.counterRevenue);
    const counterShare = t.revenue > 0 ? t.counterRevenue / t.revenue : null;

    type KpiCard = {
      label: string;
      value: string;
      sub: string;
      badge?: { text: string; tone: "good" | "bad" | "neutral" };
      accent: string;
    };

    const deltaBadge = (d: number | null, upIsGood = true): KpiCard["badge"] => {
      if (d === null) return undefined;
      const sign = d > 0 ? "▲" : d < 0 ? "▼" : "•";
      const tone = d === 0 ? "neutral" : (d > 0) === upIsGood ? "good" : "bad";
      return { text: `${sign} ${Math.abs(d * 100).toFixed(1)}%`, tone };
    };

    const fourthCard: KpiCard = input.finance
      ? {
          label: "OPERATING PROFIT",
          value: `${input.finance.operatingProfit < 0 ? "−" : ""}${money(Math.abs(input.finance.operatingProfit))}`,
          sub: input.finance.operatingMargin !== null ? `${pctText(input.finance.operatingMargin)} margin` : "Revenue less costs",
          badge: {
            text: input.finance.operatingProfit >= 0 ? "Profit" : "Loss",
            tone: input.finance.operatingProfit >= 0 ? "good" : "bad",
          },
          accent: input.finance.operatingProfit >= 0 ? C.brand : C.bad,
        }
      : {
          label: "AVERAGE SALE",
          value: money(t.averageSaleValue),
          sub: `${totalTx.toLocaleString("en-US")} total sales (${t.deliveryOrders} del · ${t.pickupOrders} pick)`,
          badge: deltaBadge(deltaRatio(t.averageSaleValue, prev.averageSaleValue)),
          accent: C.slate,
        };

    const kpis: KpiCard[] = [
      {
        label: "TOTAL SALES",
        value: money(t.revenue),
        sub: `${totalTx.toLocaleString("en-US")} sales (prev: ${prevTx.toLocaleString("en-US")})`,
        badge: deltaBadge(revDelta),
        accent: C.brand,
      },
      {
        label: "ONLINE ORDERS",
        value: money(t.onlineRevenue),
        sub: `${t.orders.toLocaleString("en-US")} orders · ${t.items.toLocaleString("en-US")} units`,
        badge: deltaBadge(onlineDelta),
        accent: C.brandDark,
      },
      {
        label: "COUNTER SALES",
        value: money(t.counterRevenue),
        sub: `${t.counterSales.toLocaleString("en-US")} sales${counterShare !== null ? ` · ${pctText(counterShare, 0)} share` : ""}`,
        badge: deltaBadge(counterDelta),
        accent: C.amber,
      },
      fourthCard,
    ];

    kpis.forEach((k, idx) => {
      const x = M + idx * (cardW + gap);
      doc.roundedRect(x, y, cardW, cardH, 6).fillAndStroke(C.white, C.border);
      doc.rect(x, y + 6, 3, cardH - 12).fill(k.accent);

      doc.font("SansBold").fontSize(6.8).fillColor(C.muted).text(k.label, x + 9, y + 8, { width: cardW - 14, lineBreak: false });

      if (k.badge) {
        doc.font("SansBold").fontSize(6.5);
        const bw = doc.widthOfString(k.badge.text) + 8;
        const bx = x + cardW - bw - 7;
        const bg = k.badge.tone === "good" ? C.goodBg : k.badge.tone === "bad" ? C.badBg : C.surface;
        const fg = k.badge.tone === "good" ? C.good : k.badge.tone === "bad" ? C.bad : C.muted;
        doc.roundedRect(bx, y + 6.5, bw, 12, 6).fill(bg);
        doc.fillColor(fg).text(k.badge.text, bx, y + 8.5, { width: bw, align: "center", lineBreak: false });
      }

      const valSize = k.value.length > 12 ? 11.5 : 13.5;
      doc.font("SansBold").fontSize(valSize).fillColor(C.ink).text(k.value, x + 9, y + 24, { width: cardW - 14, lineBreak: false });
      doc.font("Sans").fontSize(7).fillColor(C.muted).text(k.sub, x + 9, y + 44, { width: cardW - 14, height: 20 });
    });

    y += cardH + 12;

    // ── 3. EXECUTIVE HIGHLIGHTS CALLOUT ──────────────────────────────────────
    const bullets = buildHighlights(input, money);
    if (bullets.length > 0) {
      const boxStart = y;
      doc.font("Sans").fontSize(8.2);
      const measuredHeight = bullets.reduce((h, b) => h + doc.heightOfString(`•  ${b}`, { width: CW - 28 }) + 3.5, 24);
      ensureSpace(measuredHeight + 6);
      const startY = y;
      doc.roundedRect(M, startY, CW, measuredHeight, 6).fillAndStroke(C.brandSoft, C.brandBorder);
      doc.rect(M, startY, 4, measuredHeight).fill(C.brand);
      doc.font("SansBold").fontSize(8.5).fillColor(C.brandDark).text("EXECUTIVE HIGHLIGHTS", M + 12, startY + 8, { width: CW - 24, lineBreak: false });
      let by = startY + 21;
      doc.font("Sans").fontSize(8.2).fillColor(C.ink);
      for (const b of bullets) {
        doc.text(`•  ${b}`, M + 12, by, { width: CW - 24 });
        by = doc.y + 3;
      }
      y = Math.max(boxStart, startY) + measuredHeight + 14;
    }

    // ── 4. VISUAL VECTOR CHART (Hourly for Daily, Stacked Column for Multi-day) ──
    const isSingleDay = input.from === input.to;
    if (isSingleDay && input.hours.length > 0) {
      const chartH = 128;
      drawSectionHeading("Hourly Online Order Activity", "Paid online orders distributed by hour of the day.", chartH + 8);
      drawHourlyChart(doc, M, y, CW, chartH, input.hours, input.restaurant.currencySymbol);
      y += chartH + 14;
    } else if (!isSingleDay && input.days.length > 0) {
      const chartH = 142;
      drawSectionHeading("Sales Trend Over Period", "Online orders (emerald) and counter / walk-in sales (amber) across the period.", chartH + 8);
      drawStackedColumnChart(doc, M, y, CW, chartH, input.days, input.restaurant.currencySymbol);
      y += chartH + 14;
    }

    // ── 5. PAYMENT RECONCILIATION & CHANNEL SUMMARY (2-Column Cards) ─────────
    const payRows = input.payments.slice(0, 8);
    const leftCardH = Math.max(106, 36 + Math.max(1, payRows.length) * 16 + 10);
    const rightCardH = Math.max(leftCardH, 134);
    drawSectionHeading("Payment Reconciliation & Channel Mix", "Verify cash, POS, bank transfer and online collections side by side.", rightCardH + 8);

    const colGap = 10;
    const halfW = (CW - colGap) / 2;
    const cardY = y;

    // Left: Payment methods
    doc.roundedRect(M, cardY, halfW, rightCardH, 6).fillAndStroke(C.white, C.border);
    doc.font("SansBold").fontSize(8.5).fillColor(C.ink).text("Collections by Payment Method", M + 10, cardY + 9, { width: halfW - 20 });
    doc.moveTo(M + 10, cardY + 23).lineTo(M + halfW - 10, cardY + 23).lineWidth(0.5).strokeColor(C.border).stroke();
    let py = cardY + 28;
    if (payRows.length === 0) {
      doc.font("Sans").fontSize(8).fillColor(C.muted).text("No paid transactions recorded in this period.", M + 10, py + 6, { width: halfW - 20 });
    } else {
      const payTotal = payRows.reduce((s, r) => s + r.revenue, 0);
      for (const r of payRows) {
        const share = payTotal > 0 ? pctText(r.revenue / payTotal, 0) : "0%";
        doc.font("Sans").fontSize(7.6).fillColor(C.ink).text(`${r.label} (${r.count})`, M + 10, py, { width: halfW - 94, lineBreak: false, ellipsis: true });
        doc.font("SansBold").fontSize(7.8).fillColor(C.ink).text(money(r.revenue), M + halfW - 84, py, { width: 54, align: "right", lineBreak: false });
        doc.font("Sans").fontSize(7.3).fillColor(C.muted).text(share, M + halfW - 28, py + 0.3, { width: 20, align: "right", lineBreak: false });
        py += 15.5;
      }
    }

    // Right: Fulfilment & Order Breakdown
    const rx = M + halfW + colGap;
    doc.roundedRect(rx, cardY, halfW, rightCardH, 6).fillAndStroke(C.white, C.border);
    doc.font("SansBold").fontSize(8.5).fillColor(C.ink).text("Orders, Fulfilment & Adjustments", rx + 10, cardY + 9, { width: halfW - 20 });
    doc.moveTo(rx + 10, cardY + 23).lineTo(rx + halfW - 10, cardY + 23).lineWidth(0.5).strokeColor(C.border).stroke();
    const summaryPairs: Array<[string, string]> = [
      ["Online food subtotal", money(input.onlineSummary.subtotal)],
      ["Delivery fees collected", money(input.onlineSummary.deliveryFees)],
      ["Promo discounts applied", input.onlineSummary.discounts > 0 ? `−${money(input.onlineSummary.discounts)}` : money(0)],
      ["Delivery / Pickup orders", `${t.deliveryOrders.toLocaleString("en-US")} delivery · ${t.pickupOrders.toLocaleString("en-US")} pickup`],
      ["Counter / walk-in sales", `${money(t.counterRevenue)} (${t.counterSales.toLocaleString("en-US")})`],
      ["Total product units tracked", `${(t.items + t.counterItems).toLocaleString("en-US")} units`],
    ];
    let sy = cardY + 28;
    for (const [k, v] of summaryPairs) {
      doc.font("Sans").fontSize(7.6).fillColor(C.slate).text(k, rx + 10, sy, { width: halfW - 128, lineBreak: false, ellipsis: true });
      doc.font("SansBold").fontSize(7.6).fillColor(C.ink).text(v, rx + halfW - 122, sy, { width: 112, align: "right", lineBreak: false, ellipsis: true });
      sy += 16.5;
    }

    y = cardY + rightCardH + 14;

    // ── 6. FINANCIAL & PROFIT SUMMARY (Optional — requires finance.view) ─────
    if (input.finance) {
      const f = input.finance;
      drawSectionHeading("Financial Performance & Profit Summary", "Combined online orders, counter income and recorded expenses from your books.", 126);

      // P&L compact summary table + Health ratios side-by-side
      const pnlW = CW * 0.62;
      const healthW = CW - pnlW - 10;
      const pnlH = 118;
      const pnlY = y;

      doc.roundedRect(M, pnlY, pnlW, pnlH, 6).fillAndStroke(C.white, C.border);
      const pnlRows: Array<{ label: string; value: string; bold?: boolean; highlight?: boolean; color?: string }> = [
        { label: "Total Revenue (App + Other Income)", value: money(f.revenue), bold: true },
        { label: "Less: Cost of Sales", value: `−${money(f.costOfSales)}` },
        { label: `Gross Profit (${pctText(f.grossMargin)})`, value: signedMoney(f.grossProfit, money), bold: true },
        { label: "Less: Operating Expenses", value: `−${money(f.operating)}` },
        {
          label: `Operating Profit (${pctText(f.operatingMargin)})`,
          value: signedMoney(f.operatingProfit, money),
          bold: true,
          highlight: true,
          color: f.operatingProfit >= 0 ? C.brandDark : C.bad,
        },
        { label: "Assets / Capex Purchased", value: money(f.capex) },
        { label: "Net Cash Flow (Period)", value: signedMoney(f.netCashFlow, money), bold: true },
      ];
      let rY = pnlY + 7;
      for (const pr of pnlRows) {
        if (pr.highlight) {
          doc.rect(M + 4, rY - 2, pnlW - 8, 15.5).fill(f.operatingProfit >= 0 ? C.brandSoft : C.badBg);
        }
        doc.font(pr.bold ? "SansBold" : "Sans").fontSize(7.8).fillColor(pr.color ?? C.ink).text(pr.label, M + 10, rY + 1, { width: pnlW - 100, lineBreak: false });
        doc.font(pr.bold ? "SansBold" : "Sans").fontSize(7.8).fillColor(pr.color ?? C.ink).text(pr.value, M + pnlW - 94, rY + 1, { width: 84, align: "right", lineBreak: false });
        rY += 15.5;
      }

      // Health & Cash card
      const hx = M + pnlW + 10;
      doc.roundedRect(hx, pnlY, healthW, pnlH, 6).fillAndStroke(C.surface, C.border);
      doc.font("SansBold").fontSize(8.2).fillColor(C.ink).text("Health & Cash Position", hx + 10, pnlY + 8, { width: healthW - 20 });
      const healthMetrics: Array<[string, string, string]> = [
        ["Food Cost Ratio", pctText(f.foodCostRatio), "Target 28–35%"],
        ["Labour Ratio", pctText(f.labourRatio), "Target 25–35%"],
        ["Prime Cost", pctText(f.primeCostRatio), "Keep under 65%"],
        ["Estimated Cash", signedMoney(f.cashPosition, money), "Cumulative to end date"],
      ];
      let hy = pnlY + 24;
      for (const [label, val, hint] of healthMetrics) {
        doc.font("Sans").fontSize(7.5).fillColor(C.slate).text(label, hx + 10, hy, { width: healthW - 76, lineBreak: false });
        doc.font("SansBold").fontSize(8).fillColor(C.ink).text(val, hx + healthW - 72, hy - 0.5, { width: 62, align: "right", lineBreak: false });
        doc.font("Sans").fontSize(6.5).fillColor(C.muted).text(hint, hx + 10, hy + 10, { width: healthW - 20, lineBreak: false });
        hy += 22.5;
      }

      y = pnlY + pnlH + 12;

      // Top Expense Categories
      if (f.expenses.length > 0) {
        const expRows = f.expenses.slice(0, 8);
        drawTable(doc, {
          getY: () => y,
          setY: (next) => { y = next; },
          ensureSpace,
          title: "Top Expense Categories",
          columns: [
            { header: "Category", width: CW * 0.42, align: "left" },
            { header: "Group", width: CW * 0.24, align: "left" },
            { header: "Amount", width: CW * 0.2, align: "right" },
            { header: "Share", width: CW * 0.14, align: "right" },
          ],
          rows: expRows.map((e) => [e.label, e.groupLabel, money(e.amount), pctText(e.share, 1)]),
        });
      }
    }

    // ── 7. TOP SELLING PRODUCTS ──────────────────────────────────────────────
    const topItems = input.items.slice(0, 15);
    if (topItems.length > 0) {
      drawSectionHeading("Top Selling Products", "Combined online order items and itemised counter sales ranked by revenue.");
      const itemGrand = input.items.reduce((s, r) => s + r.revenue, 0);
      drawTable(doc, {
        getY: () => y,
        setY: (next) => { y = next; },
        ensureSpace,
        columns: [
          { header: "#", width: 24, align: "left" },
          { header: "Product", width: CW - 24 - 55 - 55 - 55 - 88 - 54, align: "left" },
          { header: "Online", width: 55, align: "right" },
          { header: "Counter", width: 55, align: "right" },
          { header: "Units", width: 55, align: "right" },
          { header: "Revenue", width: 88, align: "right" },
          { header: "Share", width: 54, align: "right" },
        ],
        rows: topItems.map((it, idx) => [
          String(idx + 1),
          truncateText(it.label, 38),
          it.items.toLocaleString("en-US"),
          it.counterItems.toLocaleString("en-US"),
          (it.items + it.counterItems).toLocaleString("en-US"),
          money(it.revenue),
          itemGrand > 0 ? pctText(it.revenue / itemGrand, 1) : "—",
        ]),
        totalRow: [
          "",
          `Total (${input.items.length} products)`,
          input.items.reduce((s, r) => s + r.items, 0).toLocaleString("en-US"),
          input.items.reduce((s, r) => s + r.counterItems, 0).toLocaleString("en-US"),
          input.items.reduce((s, r) => s + r.items + r.counterItems, 0).toLocaleString("en-US"),
          money(itemGrand),
          itemGrand > 0 ? "100.0%" : "—",
        ],
      });
    }

    // ── 8. BRANCH PERFORMANCE (when All branches & >= 1 branch) ──────────────
    if (input.branches.length > 1) {
      drawSectionHeading("Performance by Branch", "Sales volume and revenue distribution across branches.", 60);
      const bGrand = input.branches.reduce((s, r) => s + r.revenue, 0);
      drawTable(doc, {
        getY: () => y,
        setY: (next) => { y = next; },
        ensureSpace,
        columns: [
          { header: "Branch", width: CW - 46 - 76 - 50 - 76 - 82 - 46, align: "left" },
          { header: "Orders", width: 46, align: "right" },
          { header: "Online", width: 76, align: "right" },
          { header: "Counter", width: 50, align: "right" },
          { header: "Counter Rev.", width: 76, align: "right" },
          { header: "Total", width: 82, align: "right" },
          { header: "Share", width: 46, align: "right" },
        ],
        rows: input.branches.map((b) => [
          b.label,
          b.orders.toLocaleString("en-US"),
          money(b.onlineRevenue),
          b.counterSales.toLocaleString("en-US"),
          money(b.counterRevenue),
          money(b.revenue),
          bGrand > 0 ? pctText(b.revenue / bGrand, 1) : "—",
        ]),
        totalRow: [
          "All branches",
          input.branches.reduce((s, r) => s + r.orders, 0).toLocaleString("en-US"),
          money(input.branches.reduce((s, r) => s + r.onlineRevenue, 0)),
          input.branches.reduce((s, r) => s + r.counterSales, 0).toLocaleString("en-US"),
          money(input.branches.reduce((s, r) => s + r.counterRevenue, 0)),
          money(bGrand),
          bGrand > 0 ? "100.0%" : "—",
        ],
      });
    }

    // ── 9. DAILY BREAKDOWN TABLE (for Weekly / Monthly / Custom) ─────────────
    if (!isSingleDay && input.days.length > 0) {
      drawSectionHeading("Daily Sales Breakdown", "Every active day in the reporting period (newest first).");
      const sortedDays = [...input.days].sort((a, b) => (a.key < b.key ? 1 : -1));
      drawTable(doc, {
        getY: () => y,
        setY: (next) => { y = next; },
        ensureSpace,
        columns: [
          { header: "Date", width: CW - 58 - 88 - 58 - 88 - 96, align: "left" },
          { header: "Orders", width: 58, align: "right" },
          { header: "Online", width: 88, align: "right" },
          { header: "Counter", width: 58, align: "right" },
          { header: "Counter Rev.", width: 88, align: "right" },
          { header: "Total", width: 96, align: "right" },
        ],
        rows: sortedDays.map((d) => [
          formatFullDate(d.key),
          d.orders.toLocaleString("en-US"),
          money(d.onlineRevenue),
          d.counterSales.toLocaleString("en-US"),
          money(d.counterRevenue),
          money(d.revenue),
        ]),
        totalRow: [
          `Total (${sortedDays.length} active ${sortedDays.length === 1 ? "day" : "days"})`,
          t.orders.toLocaleString("en-US"),
          money(t.onlineRevenue),
          t.counterSales.toLocaleString("en-US"),
          money(t.counterRevenue),
          money(t.revenue),
        ],
      });
    } else if (isSingleDay && input.menus.length > 0) {
      drawSectionHeading("Sales by Menu", "Breakdown across active menus for the day.");
      const mGrand = input.menus.reduce((s, r) => s + r.revenue, 0);
      drawTable(doc, {
        getY: () => y,
        setY: (next) => { y = next; },
        ensureSpace,
        columns: [
          { header: "Menu", width: CW - 70 - 95 - 95 - 95 - 55, align: "left" },
          { header: "Units", width: 70, align: "right" },
          { header: "Online", width: 95, align: "right" },
          { header: "Counter", width: 95, align: "right" },
          { header: "Total", width: 95, align: "right" },
          { header: "Share", width: 55, align: "right" },
        ],
        rows: input.menus.map((m) => [
          truncateText(m.label, 34),
          (m.items + m.counterItems).toLocaleString("en-US"),
          money(m.onlineRevenue),
          money(m.counterRevenue),
          money(m.revenue),
          mGrand > 0 ? pctText(m.revenue / mGrand, 1) : "—",
        ]),
      });
    }

    // ── 10. DAILY CLOSEOUT SIGN-OFF BLOCK ────────────────────────────────────
    if (input.period === "daily") {
      ensureSpace(64);
      y += 6;
      doc.roundedRect(M, y, CW, 52, 6).fillAndStroke(C.surface, C.border);
      doc.font("SansBold").fontSize(8).fillColor(C.slate).text("DAILY CLOSEOUT SIGN-OFF", M + 12, y + 8, { width: CW - 24 });
      const sigW = (CW - 44) / 3;
      const sigLabels = ["Prepared by (Name & Signature)", "Verified by (Manager / Supervisor)", "Date & Time"];
      sigLabels.forEach((lbl, i) => {
        const sx = M + 12 + i * (sigW + 10);
        doc.moveTo(sx, y + 36).lineTo(sx + sigW, y + 36).lineWidth(0.7).strokeColor(C.muted).stroke();
        doc.font("Sans").fontSize(7).fillColor(C.muted).text(lbl, sx, y + 39, { width: sigW, lineBreak: false });
      });
      y += 58;
    }

    // Footnote — tuck cleanly above the footer line so a single footnote never spills onto an otherwise empty page.
    if (y + 18 > FOOTER_Y - 10) addPage();
    doc.font("SansItalic").fontSize(7).fillColor(C.muted).text(
      `Online orders include paid orders only (cancelled and refunded excluded). Counter sales reflect recorded walk-in & catering income on their sale dates. All times in ${input.timezone}.`,
      M,
      Math.max(y - 4, M),
      { width: CW }
    );

    // ── 11. STAMP RUNNING HEADERS (PAGES 2+) & FOOTERS (ALL PAGES) ───────────
    const range = doc.bufferedPageRange();
    for (let i = range.start; i < range.start + range.count; i++) {
      doc.switchToPage(i);
      const pageNum = i - range.start + 1;

      if (pageNum > 1) {
        doc.rect(0, 0, PAGE_W, 4).fill(C.brand);
        doc.font("SansBold").fontSize(8).fillColor(C.ink).text(input.restaurant.name, M, 18, { width: CW * 0.5, lineBreak: false });
        doc.font("Sans").fontSize(7.5).fillColor(C.muted).text(`${input.periodTitle}  ·  ${input.periodLabel}  ·  ${input.branchLabel}`, M + CW * 0.4, 18.5, { width: CW * 0.6, align: "right", lineBreak: false });
        doc.moveTo(M, 32).lineTo(PAGE_W - M, 32).lineWidth(0.5).strokeColor(C.border).stroke();
      }

      doc.moveTo(M, FOOTER_Y - 6).lineTo(PAGE_W - M, FOOTER_Y - 6).lineWidth(0.5).strokeColor(C.border).stroke();
      doc.font("Sans").fontSize(7).fillColor(C.muted).text(
        `${input.restaurant.name}  ·  Confidential Business Report  ·  Generated ${input.generatedAt}`,
        M,
        FOOTER_Y,
        { width: CW - 70, lineBreak: false }
      );
      doc.font("SansBold").fontSize(7.2).fillColor(C.slate).text(
        `Page ${pageNum} of ${range.count}`,
        PAGE_W - M - 70,
        FOOTER_Y,
        { width: 70, align: "right", lineBreak: false }
      );
    }

    doc.end();
  });
}

function signedMoney(kobo: number, fmt: (k: number) => string): string {
  return kobo < 0 ? `−${fmt(Math.abs(kobo))}` : fmt(kobo);
}

function drawMonogram(doc: PDFKit.PDFDocument, x: number, y: number, size: number, name: string) {
  doc.roundedRect(x, y, size, size, 8).fill(C.brand);
  doc.font("SansBold").fontSize(18).fillColor(C.white).text(initialsOf(name), x, y + size / 2 - 10, { width: size, align: "center", lineBreak: false });
}

function buildHighlights(input: ExecutivePdfInput, money: (k: number) => string): string[] {
  const out: string[] = [];
  const { totals: t, previous: p } = input;
  const d = deltaRatio(t.revenue, p.revenue);

  if (t.revenue === 0 && t.orders + t.counterSales === 0) {
    out.push("No paid online orders or counter sales were recorded in this reporting period.");
    return out;
  }

  if (d !== null) {
    const dir = d > 0.005 ? "increased by" : d < -0.005 ? "decreased by" : "held steady near";
    if (Math.abs(d) > 0.005) {
      out.push(`Total sales ${dir} ${Math.abs(d * 100).toFixed(1)}% (${money(t.revenue)}) compared with ${input.comparisonLabel} (${money(p.revenue)}).`);
    } else {
      out.push(`Total sales held steady at ${money(t.revenue)} compared with ${input.comparisonLabel} (${money(p.revenue)}).`);
    }
  } else {
    out.push(`Total sales reached ${money(t.revenue)} across ${(t.orders + t.counterSales).toLocaleString("en-US")} completed transactions.`);
  }

  if (t.revenue > 0) {
    const onlinePct = ((t.onlineRevenue / t.revenue) * 100).toFixed(0);
    const counterPct = ((t.counterRevenue / t.revenue) * 100).toFixed(0);
    out.push(`Channel mix: ${onlinePct}% online orders (${money(t.onlineRevenue)}) and ${counterPct}% counter / walk-in sales (${money(t.counterRevenue)}).`);
  }

  const topItem = input.items.find((i) => i.key !== "unlisted");
  if (topItem) {
    const units = topItem.items + topItem.counterItems;
    out.push(`Top selling item: ${topItem.label} with ${units.toLocaleString("en-US")} units sold (${money(topItem.revenue)}).`);
  }

  if (input.from === input.to) {
    const peakHour = input.hours.reduce<{ hour: number; orders: number; revenue: number } | null>((best, h) => (!best || h.revenue > best.revenue ? h : best), null);
    if (peakHour && peakHour.revenue > 0) {
      out.push(`Peak online hour: ${hourLabel(peakHour.hour)}–${hourLabel((peakHour.hour + 1) % 24)} with ${peakHour.orders} order${peakHour.orders === 1 ? "" : "s"} (${money(peakHour.revenue)}).`);
    }
  } else {
    const bestDay = input.days.reduce<SalesReportRow | null>((best, r) => (!best || r.revenue > best.revenue ? r : best), null);
    if (bestDay && bestDay.revenue > 0) {
      out.push(`Strongest day: ${formatFullDate(bestDay.key)} generating ${money(bestDay.revenue)} (${bestDay.orders + bestDay.counterSales} sales).`);
    }
  }

  if (input.finance && input.finance.insights.length > 0) {
    const topInsight = input.finance.insights[0];
    out.push(`${topInsight.title}: ${topInsight.detail}`);
  }

  return out.slice(0, 5);
}

function niceAxisMax(val: number): number {
  if (val <= 0) return 100_000;
  const mag = Math.pow(10, Math.floor(Math.log10(val)));
  const norm = val / mag;
  const step = norm <= 1.2 ? 1.2 : norm <= 2 ? 2 : norm <= 3 ? 3 : norm <= 5 ? 5 : 10;
  return step * mag;
}

function drawStackedColumnChart(
  doc: PDFKit.PDFDocument,
  x: number,
  y: number,
  w: number,
  h: number,
  days: SalesReportRow[],
  symbol: string
) {
  doc.roundedRect(x, y, w, h, 6).fillAndStroke(C.white, C.border);

  // Legend at top-right
  const legendY = y + 9;
  doc.rect(x + w - 165, legendY + 1, 7, 7).fill(C.brand);
  doc.font("Sans").fontSize(7.2).fillColor(C.slate).text("Online orders", x + w - 155, legendY, { lineBreak: false });
  doc.rect(x + w - 85, legendY + 1, 7, 7).fill(C.amber);
  doc.text("Counter sales", x + w - 75, legendY, { lineBreak: false });

  const padL = 48;
  const padR = 14;
  const padT = 24;
  const padB = 22;
  const plotX = x + padL;
  const plotY = y + padT;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  // Aggregate into <= 31 buckets if range is long so bars stay readable.
  const series = days.length <= 31 ? days : compressBuckets(days, 24);
  const rawMax = Math.max(1, ...series.map((d) => d.onlineRevenue + d.counterRevenue));
  const yMax = niceAxisMax(rawMax);

  // Gridlines (4 intervals)
  for (let i = 0; i <= 4; i++) {
    const gy = plotY + plotH - (plotH * i) / 4;
    const val = Math.round((yMax * i) / 4);
    doc.moveTo(plotX, gy).lineTo(plotX + plotW, gy).lineWidth(0.5).strokeColor(i === 0 ? C.muted : C.border).stroke();
    doc.font("Sans").fontSize(6.6).fillColor(C.muted).text(compactMoney(val, symbol), x + 4, gy - 3.5, { width: padL - 9, align: "right", lineBreak: false });
  }

  const slotW = plotW / Math.max(1, series.length);
  const barW = Math.max(4, Math.min(26, slotW * 0.64));
  const labelEvery = series.length <= 10 ? 1 : series.length <= 20 ? 2 : Math.ceil(series.length / 8);

  series.forEach((d, idx) => {
    const cx = plotX + idx * slotW + slotW / 2;
    const bx = cx - barW / 2;
    const onlineH = (d.onlineRevenue / yMax) * plotH;
    const counterH = (d.counterRevenue / yMax) * plotH;

    if (onlineH > 0.5) {
      doc.rect(bx, plotY + plotH - onlineH, barW, onlineH).fill(C.brand);
    }
    if (counterH > 0.5) {
      doc.rect(bx, plotY + plotH - onlineH - counterH, barW, counterH).fill(C.amber);
    }

    if (idx % labelEvery === 0 || idx === series.length - 1) {
      const lbl = d.key.length === 10 ? formatShortDate(d.key) : d.label;
      doc.font("Sans").fontSize(6.5).fillColor(C.muted).text(lbl, cx - 22, plotY + plotH + 5, { width: 44, align: "center", lineBreak: false });
    }
  });
}

function drawHourlyChart(
  doc: PDFKit.PDFDocument,
  x: number,
  y: number,
  w: number,
  h: number,
  hours: Array<{ hour: number; orders: number; revenue: number }>,
  symbol: string
) {
  doc.roundedRect(x, y, w, h, 6).fillAndStroke(C.white, C.border);

  const minH = Math.min(8, ...hours.map((r) => r.hour));
  const maxH = Math.max(21, ...hours.map((r) => r.hour));
  const map = new Map(hours.map((r) => [r.hour, r]));
  const slots: Array<{ hour: number; revenue: number; orders: number }> = [];
  for (let hr = minH; hr <= maxH; hr++) {
    const found = map.get(hr);
    slots.push({ hour: hr, revenue: found?.revenue ?? 0, orders: found?.orders ?? 0 });
  }

  const padL = 48;
  const padR = 14;
  const padT = 16;
  const padB = 22;
  const plotX = x + padL;
  const plotY = y + padT;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const yMax = niceAxisMax(Math.max(1, ...slots.map((s) => s.revenue)));
  for (let i = 0; i <= 3; i++) {
    const gy = plotY + plotH - (plotH * i) / 3;
    const val = Math.round((yMax * i) / 3);
    doc.moveTo(plotX, gy).lineTo(plotX + plotW, gy).lineWidth(0.5).strokeColor(i === 0 ? C.muted : C.border).stroke();
    doc.font("Sans").fontSize(6.6).fillColor(C.muted).text(compactMoney(val, symbol), x + 4, gy - 3.5, { width: padL - 9, align: "right", lineBreak: false });
  }

  const slotW = plotW / Math.max(1, slots.length);
  const barW = Math.max(6, Math.min(24, slotW * 0.62));
  const labelEvery = slots.length <= 14 ? 1 : 2;

  slots.forEach((s, idx) => {
    const cx = plotX + idx * slotW + slotW / 2;
    const bh = (s.revenue / yMax) * plotH;
    if (bh > 0.5) {
      doc.roundedRect(cx - barW / 2, plotY + plotH - bh, barW, bh, 2).fill(C.brand);
    }
    if (idx % labelEvery === 0) {
      doc.font("Sans").fontSize(6.5).fillColor(C.muted).text(hourLabel(s.hour), cx - 14, plotY + plotH + 5, { width: 28, align: "center", lineBreak: false });
    }
  });
}

function compressBuckets(days: SalesReportRow[], target: number): SalesReportRow[] {
  const step = Math.ceil(days.length / target);
  const out: SalesReportRow[] = [];
  for (let i = 0; i < days.length; i += step) {
    const slice = days.slice(i, i + step);
    const first = slice[0];
    out.push({
      key: first.key,
      label: formatShortDate(first.key),
      orders: slice.reduce((s, r) => s + r.orders, 0),
      items: slice.reduce((s, r) => s + r.items, 0),
      subtotal: slice.reduce((s, r) => s + r.subtotal, 0),
      deliveryFees: slice.reduce((s, r) => s + r.deliveryFees, 0),
      discounts: slice.reduce((s, r) => s + r.discounts, 0),
      onlineRevenue: slice.reduce((s, r) => s + r.onlineRevenue, 0),
      counterSales: slice.reduce((s, r) => s + r.counterSales, 0),
      counterItems: slice.reduce((s, r) => s + r.counterItems, 0),
      counterRevenue: slice.reduce((s, r) => s + r.counterRevenue, 0),
      revenue: slice.reduce((s, r) => s + r.revenue, 0),
    });
  }
  return out;
}

interface TableColumn {
  header: string;
  width: number;
  align: "left" | "right";
}

function drawTable(
  doc: PDFKit.PDFDocument,
  cfg: {
    getY: () => number;
    setY: (next: number) => void;
    ensureSpace: (needed: number) => void;
    title?: string;
    columns: TableColumn[];
    rows: string[][];
    totalRow?: string[];
  }
) {
  const headH = 20;
  const rowH = 17.5;

  if (cfg.title) {
    cfg.ensureSpace(headH + rowH * 2 + 18);
    doc.font("SansBold").fontSize(9).fillColor(C.ink).text(cfg.title, M, cfg.getY(), { width: CW, lineBreak: false });
    cfg.setY(cfg.getY() + 14);
  } else {
    cfg.ensureSpace(headH + rowH * 2);
  }

  const drawHeader = () => {
    const hy = cfg.getY();
    doc.roundedRect(M, hy, CW, headH, 4).fill(C.brand);
    let cx = M;
    doc.font("SansBold").fontSize(7.4).fillColor(C.white);
    for (const col of cfg.columns) {
      doc.text(col.header, cx + 6, hy + 6, { width: col.width - 12, align: col.align, lineBreak: false });
      cx += col.width;
    }
    cfg.setY(hy + headH);
  };

  drawHeader();

  cfg.rows.forEach((row, idx) => {
    if (cfg.getY() + rowH > BOTTOM_LIMIT) {
      cfg.ensureSpace(headH + rowH);
      drawHeader();
    }
    const ry = cfg.getY();
    if (idx % 2 === 1) {
      doc.rect(M, ry, CW, rowH).fill(C.surface);
    }
    let cx = M;
    doc.font("Sans").fontSize(7.6).fillColor(C.ink);
    cfg.columns.forEach((col, cIdx) => {
      doc.text(row[cIdx] ?? "", cx + 6, ry + 5, { width: col.width - 12, align: col.align, lineBreak: false, ellipsis: true });
      cx += col.width;
    });
    doc.moveTo(M, ry + rowH).lineTo(M + CW, ry + rowH).lineWidth(0.35).strokeColor(C.border).stroke();
    cfg.setY(ry + rowH);
  });

  if (cfg.totalRow) {
    if (cfg.getY() + rowH + 2 > BOTTOM_LIMIT) {
      cfg.ensureSpace(headH + rowH);
      drawHeader();
    }
    const ty = cfg.getY();
    doc.rect(M, ty, CW, rowH + 1).fill(C.brandSoft);
    let cx = M;
    doc.font("SansBold").fontSize(7.8).fillColor(C.brandDark);
    cfg.columns.forEach((col, cIdx) => {
      doc.text(cfg.totalRow![cIdx] ?? "", cx + 6, ty + 5.5, { width: col.width - 12, align: col.align, lineBreak: false, ellipsis: true });
      cx += col.width;
    });
    cfg.setY(ty + rowH + 1);
  }

  cfg.setY(cfg.getY() + 14);
}
