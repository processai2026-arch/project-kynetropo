import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Eye, Pencil, Plus, Trash2 } from "lucide-react";
import { PageHeader } from "@/components/shared/PageHeader";
import { RecordListPage } from "@/components/shared/RecordListPage";
import { ListShell, type Column } from "@/components/shared/ListShell";
import { ListText, NameCell } from "@/components/shared/ListCells";
import { NativeSelect } from "@/components/shared/Field";
import { ActionDialog } from "@/components/shared/ActionDialog";
import { Button } from "@/components/ui/button";
import { DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { listSubtitle, useClientList } from "@/hooks/useClientList";
import { opsProjectsApi } from "@/lib/api/ops";
import type { OpsProject } from "@/types/ops";
import { CodeText, HEALTH_OPTIONS, HealthBadge, PRIORITY_OPTIONS, PROJECT_STAGES, PriorityBadge, rupees } from "./components/crm";

export default function Projects() {
  const navigate = useNavigate();
  const [removing, setRemoving] = useState<OpsProject | null>(null);

  // In Project ID order, as the API returns them.
  const list = useClientList<OpsProject>(async () => (await opsProjectsApi.list()).data ?? [], {
    searchText: (p) => [p.project_code, p.name, p.client_code, p.client_name, p.owner],
    sorts: {
      code: (p) => p.project_code,
      name: (p) => p.name.toLowerCase(),
      client: (p) => p.client_name?.toLowerCase(),
      stage: (p) => PROJECT_STAGES.indexOf(p.stage as (typeof PROJECT_STAGES)[number]),
      deadline: (p) => p.deadline,
      quoted: (p) => Number(p.quoted),
      balance: (p) => Number(p.balance),
    },
    filters: {
      stage: (p, v) => p.stage === v,
      health: (p, v) => p.health === v,
      priority: (p, v) => p.priority === v,
    },
  });

  const red = useMemo(() => list.allRows.filter((p) => p.health === "red").length, [list.allRows]);
  const yellow = useMemo(() => list.allRows.filter((p) => p.health === "yellow").length, [list.allRows]);

  const columns: Column<OpsProject>[] = [
    { key: "code", label: "Project ID", sortKey: "code", render: (p) => <CodeText code={p.project_code} /> },
    { key: "name", label: "Project", sortKey: "name", render: (p) => <NameCell id={p.id} name={p.name} sub={p.owner || undefined} /> },
    {
      key: "client", label: "Client", sortKey: "client",
      render: (p) => (
        <Link to={`/clients/${p.client_id}`} className="flex items-center gap-1 text-primary hover:underline">
          {p.client_code && <span className="font-mono text-xs text-muted-foreground">{p.client_code}</span>}
          <ListText text={p.client_name ?? "—"} />
        </Link>
      ),
    },
    { key: "stage", label: "Stage", sortKey: "stage", truncate: true, className: "text-xs", render: (p) => p.stage },
    { key: "deadline", label: "Deadline", sortKey: "deadline", render: (p) => <span className="text-xs whitespace-nowrap">{p.deadline ?? "—"}</span> },
    { key: "health", label: "Health", render: (p) => <HealthBadge value={p.health} /> },
    { key: "priority", label: "Priority", render: (p) => <PriorityBadge value={p.priority} /> },
    { key: "quoted", label: "Amount", sortKey: "quoted", align: "right", render: (p) => rupees(p.quoted) },
    {
      key: "balance", label: "Balance", sortKey: "balance", align: "right",
      render: (p) => <span className={Number(p.balance) > 0 ? "font-medium text-danger-foreground" : "text-success-foreground"}>{rupees(p.balance)}</span>,
    },
  ];

  return (
    <RecordListPage>
      <PageHeader
        title="Projects"
        subtitle={listSubtitle(list, "project", [red > 0 && `${red} critical`, yellow > 0 && `${yellow} at risk`])}
        action={<Button onClick={() => navigate("/projects/new")}><Plus className="h-4 w-4" /> New project</Button>}
      />
      <ListShell
        list={list}
        columns={columns}
        searchPlaceholder="Project ID, project or client…"
        itemLabel="project"
        rowHref={(p) => `/projects/${p.id}`}
        rowLabel={(p) => p.name}
        empty="No projects match"
        filters={<>
          <NativeSelect className="w-44" value={list.filters.stage ?? ""} placeholder="All stages" options={PROJECT_STAGES.map((s) => ({ value: s, label: s }))} onChange={(v) => list.setFilter("stage", v)} />
          <NativeSelect className="w-36" value={list.filters.health ?? ""} placeholder="All health" options={HEALTH_OPTIONS} onChange={(v) => list.setFilter("health", v)} />
          <NativeSelect className="w-36" value={list.filters.priority ?? ""} placeholder="All priority" options={PRIORITY_OPTIONS} onChange={(v) => list.setFilter("priority", v)} />
        </>}
        rowActions={(p) => (
          <>
            <DropdownMenuItem onSelect={() => navigate(`/projects/${p.id}`)}><Eye className="h-4 w-4" /> View project</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => navigate(`/projects/${p.id}/edit`)}><Pencil className="h-4 w-4" /> Edit project</DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem className="text-destructive focus:text-destructive" onSelect={() => setRemoving(p)}><Trash2 className="h-4 w-4" /> Delete project</DropdownMenuItem>
          </>
        )}
      />

      <ActionDialog
        open={removing !== null}
        onOpenChange={(v) => { if (!v) setRemoving(null); }}
        title={`Delete ${removing?.name ?? "project"}?`}
        destructive
        confirmLabel="Delete project"
        description={
          <p>
            This permanently deletes the project with its payments, bugs, meetings, notes and credentials
            {removing && Number(removing.received) > 0 && <> — including {rupees(removing.received)} of payments, which leave Finance with it</>}
            . The client stays. This cannot be undone.
          </p>
        }
        onConfirm={async () => {
          if (!removing) return;
          await opsProjectsApi.remove(removing.id);
          list.reload();
        }}
        successMessage="Project deleted"
      />
    </RecordListPage>
  );
}
