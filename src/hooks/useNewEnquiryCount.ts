import { useEffect, useState } from "react";
import { useSalesAccess } from "@/hooks/useSalesAccess";
import { salesEnquiriesApi } from "@/lib/api/salesEnquiries";

const REFRESH_MS = 60_000;

/**
 * How many website enquiries are waiting (status "new"). Zero for anyone who
 * cannot see leads, without asking the server. Every copy of the badge shares
 * apiFetch's one-minute GET cache, so the sidebar, tabs and search together
 * cost one request a minute; any write (convert, dismiss) clears that cache.
 */
export function useNewEnquiryCount(): number {
  const { can } = useSalesAccess();
  const allowed = can("sales.leads.view");
  const [count, setCount] = useState(0);

  useEffect(() => {
    if (!allowed) return;
    let live = true;
    const load = () =>
      salesEnquiriesApi.counts()
        .then((c) => { if (live) setCount(c.new ?? 0); })
        .catch(() => undefined);
    void load();
    const timer = window.setInterval(load, REFRESH_MS);
    return () => {
      live = false;
      window.clearInterval(timer);
    };
  }, [allowed]);

  return allowed ? count : 0;
}
