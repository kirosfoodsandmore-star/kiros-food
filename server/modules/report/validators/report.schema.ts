import { z } from "zod";
import { REPORT_GROUPINGS } from "../../../config/constants";
import { dateOnly, dateRangeQuery, optionalText, queryBool, uuid } from "../../../shared/validation/common";

export const REPORT_PERIODS = ["daily", "weekly", "monthly", "custom"] as const;
export type ReportPeriod = (typeof REPORT_PERIODS)[number];

export const salesReportSchema = z.object({
  query: z.object({
    ...dateRangeQuery,
    groupBy: z.enum(REPORT_GROUPINGS).default("day"),
    branchId: uuid.optional(),
    format: z.enum(["json", "csv", "xlsx"]).default("json"),
  }),
});

export const pdfReportSchema = z.object({
  query: z.object({
    period: z.enum(REPORT_PERIODS).default("daily"),
    from: dateOnly.optional(),
    to: dateOnly.optional(),
    branchId: uuid.optional(),
    includeFinance: queryBool.optional(),
    note: optionalText(140),
    disposition: z.enum(["attachment", "inline"]).default("attachment"),
  }),
});

export const dashboardSchema = z.object({ query: z.object({ branchId: uuid.optional() }) });

export type SalesReportQuery = z.infer<typeof salesReportSchema>["query"];
export type PdfReportQuery = z.infer<typeof pdfReportSchema>["query"];
