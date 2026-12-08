import { apiFetch } from "@/lib/api/client";
import type { Pagination, SalesLead } from "@/types/sales";

/** Website enquiries: leads the public websites collected, waiting to become sales leads. */

export type EnquiryKind = "price_unlock" | "demo_request" | "contact" | "meeting_booking";
export type EnquiryStatus = "new" | "converted" | "dismissed" | "spam";

export const ENQUIRY_KIND_LABELS: Record<EnquiryKind, string> = {
  price_unlock: "Pricing unlock",
  demo_request: "Demo request",
  contact: "Contact form",
  meeting_booking: "Meeting booked",
};

export interface WebsiteEnquiry {
  id: number;
  kind: EnquiryKind;
  kind_label: string;
  name: string;
  email: string;
  phone: string;
  company: string;
  message: string | null;
  page: string | null;
  external_ref: string | null;
  status: EnquiryStatus;
  lead_id: number | null;
  lead_code: string | null;
  lead_name: string | null;
  handled_by: number | null;
  handled_by_name: string | null;
  handled_at: string | null;
  created_at: string;
}

export type EnquiryCounts = Record<EnquiryStatus, number>;

export interface EnquiryConvertResult {
  enquiry: WebsiteEnquiry;
  lead: SalesLead;
  /** False when it had already been converted: `lead` is the one made then. */
  created: boolean;
}

interface Envelope<T> { success: boolean; message?: string; data: T }
interface Paginated<T> { success: boolean; data: T[]; pagination: Pagination }

function qs(params: Record<string, string | number | undefined>): string {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== "") search.set(k, String(v));
  });
  const s = search.toString();
  return s ? `?${s}` : "";
}

export const salesEnquiriesApi = {
  list: (filters: { status?: EnquiryStatus; kind?: EnquiryKind; search?: string; page?: number; limit?: number } = {}) =>
    apiFetch<Paginated<WebsiteEnquiry>>(`/admin/sales/enquiries${qs(filters)}`, { skipCache: true }),
  /** Per-status counts. Cached like other reads, so the navigation badge costs one request a minute at most. */
  counts: async (opts: { fresh?: boolean } = {}): Promise<EnquiryCounts> =>
    (await apiFetch<Envelope<EnquiryCounts>>("/admin/sales/enquiries/counts", { skipCache: opts.fresh })).data,
  get: async (id: number): Promise<WebsiteEnquiry> =>
    (await apiFetch<Envelope<WebsiteEnquiry>>(`/admin/sales/enquiries/${id}`, { skipCache: true })).data,
  convert: async (id: number): Promise<EnquiryConvertResult> =>
    (await apiFetch<Envelope<EnquiryConvertResult>>(`/admin/sales/enquiries/${id}/convert`, { method: "POST" })).data,
  setStatus: async (id: number, status: Exclude<EnquiryStatus, "converted">): Promise<WebsiteEnquiry> =>
    (await apiFetch<Envelope<WebsiteEnquiry>>(`/admin/sales/enquiries/${id}/status`, {
      method: "PUT",
      body: JSON.stringify({ status }),
    })).data,
};
