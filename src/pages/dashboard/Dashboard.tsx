import { STATUS_TONES } from "@/lib/statusTones";
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { StatCard } from "@/components/shared/StatCard";
import { RecordListPage } from "@/components/shared/RecordListPage";
import { PageHeader } from "@/components/shared/PageHeader";
import { Panel } from "@/components/shared/Panel";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { opsDashboardApi } from "@/lib/api/ops";
import type { OpsDashboardStats } from "@/types/ops";
import {
  IndianRupee, AlertCircle, TrendingUp, Clock,
} from "lucide-react";
import { LoadError } from "@/components/shared/LoadError";
import { ScrollableX } from "@/components/ui/scrollable-x";

const healthStyles: Record<string, string> = {
  green:  STATUS_TONES.success,
  yellow: STATUS_TONES.warning,
  red:    STATUS_TONES.danger,
};

export default function Dashboard() {
  const [data, setData]       = useState<OpsDashboardStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  // Loaded on its own so the numbers above never wait for the AI.
  const [aiRecs, setAiRecs]   = useState<string[] | null>(null);

  const loadStats = useCallback(async () => {
    setLoading(true);
    setError(false);
    try {
      const { data } = await opsDashboardApi.stats();
      if (!data?.money) throw new Error("Incomplete dashboard stats");
      setData(data);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void loadStats(); }, [loadStats]);
  useEffect(() => {
    opsDashboardApi.ai()
      .then(res => setAiRecs(res.data.recommendations ?? []))
      .catch(() => setAiRecs([]));
  }, []);

  const fmt = (n: number) => "₹" + n.toLocaleString("en-IN");

  if (error) return (
    <RecordListPage>
      <PageHeader title="Morning Command Center" />
      <LoadError message="Failed to load dashboard" retry={loadStats} />
    </RecordListPage>
  );

  return (
    <RecordListPage>
      <PageHeader title="Morning Command Center" />

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
          <StatCard loading={loading} title="Total Quoted"    value={data && fmt(data.money.total_quoted)}           icon={IndianRupee}   subtitleColor="muted" />
          <StatCard loading={loading} title="Total Received"  value={data && fmt(data.money.total_received)}         icon={TrendingUp}    subtitleColor="primary" />
          <StatCard loading={loading} title="Balance Due"     value={data && fmt(data.money.total_balance)}          icon={Clock}         subtitleColor="muted" />
          <StatCard loading={loading} title="This Month"      value={data && fmt(data.money.this_month_collected)}   icon={IndianRupee}   subtitleColor="primary" subtitle="collected" />
          <StatCard loading={loading} title="Red Projects"    value={data && String(data.project_health.red)}        icon={AlertCircle}   subtitleColor="muted" subtitle={data ? `${data.project_health.yellow} yellow` : undefined} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Panel title="Today's Actions" className="lg:col-span-1">
          <div className="space-y-3">
            {loading ? Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-8 w-full" />) : <>
              {(data?.today_actions.followups_today ?? []).length > 0 && (
                <div>
                  <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-1">Follow-ups Due</p>
                  {data!.today_actions.followups_today.map(f => (
                    <Link key={f.client_id} to={`/clients/${f.client_id}`}
                      className="block py-1.5 text-sm text-primary hover:underline truncate">
                      {f.client_name}
                    </Link>
                  ))}
                </div>
              )}
              {(data?.today_actions.meetings_today ?? []).length > 0 && (
                <div>
                  <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-1">Meetings Today</p>
                  {data!.today_actions.meetings_today.map(m => (
                    <p key={m.id} className="text-sm text-card-foreground py-1 truncate">
                      {m.client_name ?? "—"} — {new Date(m.date).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}
                    </p>
                  ))}
                </div>
              )}
              {(data?.today_actions.amc_due_this_month ?? []).length > 0 && (
                <div>
                  <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-1">AMC Due (next 30 days)</p>
                  {data!.today_actions.amc_due_this_month.map(a => (
                    <Link key={a.id} to="/amc" className="flex items-baseline justify-between gap-2 py-1.5 text-sm hover:underline">
                      <span className="min-w-0 truncate text-card-foreground">{a.client_name} · {a.project_name} — ₹{Number(a.amount).toLocaleString("en-IN")}</span>
                      <span className={a.days_until_due < 0 ? "shrink-0 text-xs font-medium text-danger-foreground" : "shrink-0 text-xs text-warning-foreground"}>
                        {a.days_until_due < 0 ? `${Math.abs(a.days_until_due)}d overdue` : a.days_until_due === 0 ? "today" : `in ${a.days_until_due}d`}
                      </span>
                    </Link>
                  ))}
                </div>
              )}
              {(data?.today_actions.followups_today ?? []).length === 0 &&
               (data?.today_actions.meetings_today ?? []).length === 0 &&
               (data?.today_actions.amc_due_this_month ?? []).length === 0 && (
                <p className="text-sm text-muted-foreground py-4 text-center">All clear today ✓</p>
              )}
            </>}
          </div>
        </Panel>

        <Panel title="At-Risk Projects" flush>
          <ScrollableX>
            <table data-enterprise-table="" className="w-full text-sm">
              <thead>
                <tr className="border-b bg-muted/50">
                  {["Project","Client","Health","Stage"].map(h => (
                    <th key={h} className="text-left py-2 px-3 text-xs font-medium text-muted-foreground uppercase tracking-wider">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {loading && Array.from({ length: 3 }).map((_, i) => (
                  <tr key={i} className="border-b"><td colSpan={4} className="py-2 px-3"><Skeleton className="h-4 w-full" /></td></tr>
                ))}
                {!loading && (data?.project_health.at_risk_projects ?? []).length === 0 && (
                  <tr><td colSpan={4} className="py-6 text-center text-sm text-muted-foreground">No at-risk projects</td></tr>
                )}
                {!loading && (data?.project_health.at_risk_projects ?? []).map(p => (
                  <tr key={p.id} className="border-b hover:bg-muted/30 transition-colors">
                    <td className="py-2 px-3">
                      <Link to={`/projects/${p.id}`} className="font-medium text-primary hover:underline">{p.name}</Link>
                    </td>
                    <td className="py-2 px-3 text-card-foreground">{p.client_name}</td>
                    <td className="py-2 px-3">
                      <Badge className={cn("border capitalize text-xs", healthStyles[p.health])}>{p.health}</Badge>
                    </td>
                    <td className="py-2 px-3 text-xs text-muted-foreground truncate max-w-[120px]">{p.stage}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollableX>
        </Panel>

        <Panel title="Overdue Collections" flush>
          <ScrollableX>
            <table data-enterprise-table="" className="w-full text-sm">
              <thead>
                <tr className="border-b bg-muted/50">
                  {["Client","Balance","Target Date"].map(h => (
                    <th key={h} className="text-left py-2 px-3 text-xs font-medium text-muted-foreground uppercase tracking-wider">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {loading && Array.from({ length: 3 }).map((_, i) => (
                  <tr key={i} className="border-b"><td colSpan={3} className="py-2 px-3"><Skeleton className="h-4 w-full" /></td></tr>
                ))}
                {!loading && (data?.money.overdue_collections ?? []).length === 0 && (
                  <tr><td colSpan={3} className="py-6 text-center text-sm text-muted-foreground">No overdue collections</td></tr>
                )}
                {!loading && (data?.money.overdue_collections ?? []).map(p => (
                  <tr key={p.id} className="border-b hover:bg-muted/30 transition-colors">
                    <td className="py-2 px-3 font-medium text-card-foreground truncate max-w-[120px]">{p.client_name}</td>
                    <td className="py-2 px-3 text-danger-foreground font-medium">₹{Number(p.balance).toLocaleString("en-IN")}</td>
                    <td className="py-2 px-3 text-xs text-muted-foreground">{p.collection_target_date ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollableX>
        </Panel>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Panel title="Lead Pipeline">
          <div className="space-y-2">
            {loading ? Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-6 w-full" />) : (
              <>
                <div className="flex gap-4 text-sm mb-3">
                  <span className="text-muted-foreground">Overdue follow-ups: <strong className="text-foreground">{data?.pipeline.overdue_followups ?? 0}</strong></span>
                  <span className="text-muted-foreground">Proposals awaiting: <strong className="text-foreground">{data?.pipeline.proposals_sent ?? 0}</strong></span>
                </div>
                {(data?.pipeline.by_stage ?? []).map(s => (
                  <div key={s.stage} className="flex items-center gap-3">
                    <span className="text-sm text-muted-foreground w-40 truncate">{s.stage}</span>
                    <div className="flex-1 bg-muted rounded-full h-2">
                      <div
                        className="bg-primary h-2 rounded-full"
                        style={{ width: `${Math.min(100, (s.cnt / Math.max(...(data?.pipeline.by_stage ?? [{ cnt: 1 }]).map(x => x.cnt), 1)) * 100)}%` }}
                      />
                    </div>
                    <span className="text-sm font-medium text-card-foreground w-4 text-right">{s.cnt}</span>
                  </div>
                ))}
              </>
            )}
          </div>
        </Panel>

        <Panel title="AI Recommendations">
          <div className="space-y-2">
            {aiRecs === null ? Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-5 w-full" />) : (
              aiRecs.length > 0
                ? (aiRecs.map((rec, i) => (
                    <div key={i} className="flex gap-2 text-sm text-card-foreground leading-snug py-1">
                      <span className="text-primary mt-0.5 shrink-0">•</span>
                      <span>{rec.replace(/^[•\-–]\s*/, "")}</span>
                    </div>
                  )))
                : <p className="text-sm text-muted-foreground py-4 text-center">No recommendations available</p>
            )}
          </div>
        </Panel>
      </div>
    </RecordListPage>
  );
}
