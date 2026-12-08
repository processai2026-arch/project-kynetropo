import { lazy, Suspense, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useEffect } from "react";
import { BrowserRouter, Route, Routes, Navigate, useLocation } from "react-router-dom";
import { applySkin } from "@/lib/uiSkin";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";
import { DashboardLayout } from "@/components/DashboardLayout";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { ConfirmProvider } from "@/components/ConfirmDialog";
import { SalesViewAsProvider, SalesScope } from "@/hooks/useSalesViewAs";
import { appRoutes } from "@/routes";
import { HistoryTracker } from "@/hooks/useGoBack";
import { useSalesOnly } from "@/hooks/useSalesOnly";
import NotFound from "./pages/NotFound";

const Login = lazy(() => import("./pages/Login"));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60_000,
      gcTime: 10 * 60_000,
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});

function PageLoader() {
  return (
    <div className="flex h-screen w-full items-center justify-center bg-background">
      <div className="flex flex-col items-center gap-3">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
        <p className="text-sm text-muted-foreground">Loading…</p>
      </div>
    </div>
  );
}

/**
 * A "sales" user has the Sales app only: any other page (the ERP dashboard at
 * "/", Clients, Finance…) sends them to /sales. The server refuses those
 * pages' data for them as well; this keeps them from landing on an empty page.
 */
function SalesOnlyGate({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const { salesOnly, loading } = useSalesOnly();
  if (pathname === "/sales" || pathname.startsWith("/sales/")) return <>{children}</>;
  if (loading) return <PageLoader />;
  if (salesOnly) return <Navigate to="/sales" replace />;
  return <>{children}</>;
}

function ProtectedRoutes() {
  const { isAuthenticated, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="flex h-screen w-full items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-3">
          <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
          <p className="text-sm text-muted-foreground">Loading…</p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;

  return (
    <DashboardLayout>
      <Suspense fallback={<PageLoader />}>
        <SalesOnlyGate>
        <Routes>
          {/* Each module declares its pages in src/routes/<module>.tsx. */}
          {appRoutes.map(({ path, element: Page, salesScope }) => (
            <Route key={path} path={path} element={salesScope ? <SalesScope><Page /></SalesScope> : <Page />} />
          ))}
          <Route path="*" element={<NotFound />} />
        </Routes>
        </SalesOnlyGate>
      </Suspense>
    </DashboardLayout>
  );
}

/** The enterprise look follows the screen: on for the ERP, off for the Sales app on a phone. */
function SkinFollowsRoute() {
  const { pathname } = useLocation();
  useEffect(() => { applySkin(pathname); }, [pathname]);
  return <HistoryTracker />;
}

function LoginRoute() {
  const { isAuthenticated, loading } = useAuth();
  if (loading) return null;
  if (isAuthenticated) return <Navigate to="/" replace />;
  return <Login />;
}

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      {/*
        Each move to another screen is a transition: the screen you are on stays
        until the next one's code has loaded, instead of a blank "Loading…"
        flashing between them.
      */}
      <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <SkinFollowsRoute />
        <AuthProvider>
          <ConfirmProvider>
            {/*
              Above the router: the selected colleague has to survive
              navigating between sales screens, and the sidebar reads it too.
            */}
            <SalesViewAsProvider>
            <ErrorBoundary>
              <Suspense fallback={<PageLoader />}>
                <Routes>
                  <Route path="/login"   element={<LoginRoute />} />
                  <Route path="/*"       element={<ProtectedRoutes />} />
                </Routes>
              </Suspense>
            </ErrorBoundary>
            </SalesViewAsProvider>
          </ConfirmProvider>
        </AuthProvider>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
