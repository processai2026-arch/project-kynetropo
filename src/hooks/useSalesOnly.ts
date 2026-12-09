import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { salesAccessApi } from "@/lib/api/sales";
import type { SalesMe } from "@/types/sales";

/**
 * Is the signed-in account app-only: role "sales" (Access control), or any
 * account not listed in the server's ERP_WEB_USERS?
 *
 * Such an account has the Sales app and nothing else, on the phone and on a
 * computer: the ERP pages are not offered and the server refuses them too
 * (AdminMiddleware::salesAppAllows). Shares its cache with useSalesAccess.
 */
export function useSalesOnly(): { salesOnly: boolean; loading: boolean } {
  const { isAuthenticated } = useAuth();
  const { data, isLoading } = useQuery<SalesMe>({
    queryKey: ["sales", "me"],
    queryFn: salesAccessApi.me,
    staleTime: 5 * 60_000,
    retry: 1,
    enabled: isAuthenticated,
  });
  // erp_access comes from the server (role "sales", or not listed in ERP_WEB_USERS);
  // the role check covers a server that predates it.
  const salesOnly = !!data && (data.erp_access === false || data.staff_role === "sales");
  return { salesOnly, loading: isAuthenticated && isLoading };
}

/** Where "open the client" goes: the ERP client page, or for a "sales" user the Sales clients list. */
export function useClientLink(): (clientId: number | string) => string {
  const { salesOnly } = useSalesOnly();
  return (clientId) => (salesOnly ? "/sales/clients" : `/clients/${clientId}`);
}
