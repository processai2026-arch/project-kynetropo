import { STATUS_TONES } from "@/lib/statusTones";
/* eslint-disable react-refresh/only-export-components */
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

/** A client's journey, in order (AdminOpsClientController::STAGES). */
export const CLIENT_STAGES = [
  "First Meetup", "Quotation Sent", "Quotation Accepted", "Onboarding", "Requirements", "Scope Freeze",
  "Advance Paid", "Development", "QA", "Delivery", "Full Payment", "Closed",
] as const;

/** A project's journey, in order. */
export const PROJECT_STAGES = [
  "Lead", "Onboarding", "Requirements", "Scope Freeze", "Development",
  "Internal QA", "Client UAT", "Bug Fixing", "Delivered", "Closed",
] as const;

export const HEALTH_OPTIONS = [
  { value: "green", label: "Green" },
  { value: "yellow", label: "Yellow" },
  { value: "red", label: "Red" },
];

export const PRIORITY_OPTIONS = [
  { value: "low", label: "Low" },
  { value: "medium", label: "Medium" },
  { value: "high", label: "High" },
  { value: "critical", label: "Critical" },
];

const HEALTH_STYLES: Record<string, string> = {
  green: STATUS_TONES.success,
  yellow: STATUS_TONES.warning,
  red: STATUS_TONES.danger,
};

const PRIORITY_STYLES: Record<string, string> = {
  low: STATUS_TONES.neutral,
  medium: STATUS_TONES.info,
  high: STATUS_TONES.warning,
  critical: STATUS_TONES.danger,
};

export function HealthBadge({ value }: { value: string | null | undefined }) {
  if (!value) return <span className="text-muted-foreground">—</span>;
  return <Badge className={cn("border capitalize", HEALTH_STYLES[value] ?? "bg-muted text-muted-foreground")}>{value}</Badge>;
}

export function PriorityBadge({ value }: { value: string | null | undefined }) {
  if (!value) return <span className="text-muted-foreground">—</span>;
  return <Badge className={cn("border capitalize", PRIORITY_STYLES[value] ?? "bg-muted text-muted-foreground")}>{value}</Badge>;
}

/** A Client ID / Project ID as a list shows it. */
export function CodeText({ code }: { code: string | null | undefined }) {
  return <span className="font-mono text-sm whitespace-nowrap">{code || "—"}</span>;
}

/** ₹ with Indian grouping and no paise — how the CRM writes amounts. */
export const rupees = (n: number | string | null | undefined) =>
  n === null || n === undefined || n === "" ? "—" : `₹${Number(n).toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;
