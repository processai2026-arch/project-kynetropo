import { useCallback, useEffect, useRef, useState } from "react";
import { useParams, useNavigate, Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { BusyLabel, RefreshLoader } from "@/components/ui/loader";
import { usePending } from "@/hooks/usePending";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { opsBugsApi } from "@/lib/api/ops";
import { errorMessage } from "@/lib/api/errors";
import type { OpsBug, OpsBugComment } from "@/types/ops";
import {
  Bug, ImageIcon, MessageSquare, Clock,
  Send, Pencil, CheckCircle, AlertCircle, RefreshCw,
  User, Calendar, FolderKanban, Check, Upload, X, Plus,
} from "lucide-react";
import { toast } from "sonner";
import { RecordProfileHeader } from "@/components/shared/RecordProfileHeader";
import { RecordDetailPage } from "@/components/shared/RecordDetailPage";
import { Panel } from "@/components/shared/Panel";
import { PaginationBar } from "@/components/shared/PaginationBar";
import { usePaged } from "@/hooks/usePaged";

import { useGoBack } from "@/hooks/useGoBack";
import { priorityLabels, priorityStyles, statusStyles } from "./bugTones";

const statusOrder = ["open", "in_progress", "fixed", "retest", "closed"];

const statusIcon: Record<string, React.ReactNode> = {
  open:        <AlertCircle className="h-3.5 w-3.5" />,
  in_progress: <RefreshCw className="h-3.5 w-3.5" />,
  fixed:       <CheckCircle className="h-3.5 w-3.5" />,
  retest:      <RefreshCw className="h-3.5 w-3.5" />,
  closed:      <CheckCircle className="h-3.5 w-3.5" />,
  wont_fix:    <AlertCircle className="h-3.5 w-3.5" />,
};

type BugDetail = OpsBug & {
  screenshots: { id: number; file_path: string; uploaded_by?: string; created_at?: string }[];
  comments: (OpsBugComment & { status_at?: string })[];
  history: { id: number; action: string; description: string; done_by: string; created_at: string }[];
};

function ScreenshotPreview({ bugId, screenshot }: { bugId: number; screenshot: BugDetail["screenshots"][number] }) {
  const stored = screenshot.file_path.startsWith("uploads/bug_screenshots/");
  const [preview, setPreview] = useState<string>();
  const [failed, setFailed] = useState(false);
  const { id } = screenshot;
  useEffect(() => {
    if (!stored) return;
    const controller = new AbortController();
    let objectUrl: string | undefined;
    void opsBugsApi.viewScreenshot(bugId, id, controller.signal).then((image) => {
      if (controller.signal.aborted) return;
      objectUrl = URL.createObjectURL(image);
      setPreview(objectUrl);
    }).catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [bugId, id, stored]);
  const src = stored ? preview : screenshot.file_path;
  if (failed) return <p className="p-2 text-xs text-muted-foreground">Screenshot unavailable</p>;
  if (!src) return null;
  return <img src={src} alt="Bug screenshot" className="w-full h-full object-cover group-hover:scale-105 transition-transform" />;
}

export default function BugDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { goBack } = useGoBack();
  const [bug, setBug]           = useState<BugDetail | null>(null);
  const [loading, setLoading]   = useState(true);
  const [comment, setComment]   = useState("");
  const [author, setAuthor]     = useState("");
  const { run, pending } = usePending();
  const sending = pending("comment");
  const updatingStatus = pending("status");
  const savingSteps = pending("steps");
  const uploadingScreenshots = pending("upload");
  const savingScreenshots = uploadingScreenshots || pending("remove");
  const [newStatus, setNewStatus] = useState("");
  const [editingSteps, setEditingSteps] = useState(false);
  const [stepsValue, setStepsValue]     = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);
  const screenshotRevision = useRef(0);

  const currentId = useRef(id);
  currentId.current = id;
  const activeRead = useRef(0);
  const load = useCallback(async () => {
    if (!id || currentId.current !== id) return;
    setLoading(true);
    const request = ++activeRead.current;
    const revision = screenshotRevision.current;
    try {
      const res = await opsBugsApi.get(Number(id));
      if (request !== activeRead.current) return;
      const data = res.data as BugDetail;
      setBug(current => current?.id === data.id && revision !== screenshotRevision.current
        ? { ...data, screenshots: current.screenshots } : data);
      setNewStatus(data.status);
    } catch {
      if (request === activeRead.current) toast.error("Failed to load bug");
    } finally {
      if (request === activeRead.current) setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    setEditingSteps(false);
    void load();
    const sequence = activeRead;
    return () => { sequence.current++; };
  }, [load]);

  const handleSendComment = async () => {
    if (!comment.trim() || !bug || sending) return;
    await run("comment", async () => {
      try {
        await opsBugsApi.addComment(bug.id, comment.trim(), author || "Anonymous");
        toast.success("Comment added");
        setComment("");
        load();
      } catch { toast.error("Failed to add comment"); }
    });
  };

  const handleStatusChange = async (status: string) => {
    if (!bug || status === bug.status || updatingStatus) return;
    await run("status", async () => {
      try {
        await opsBugsApi.update(bug.id, { status: status as OpsBug["status"] });
        toast.success(`Status → ${status.replace("_", " ")}`);
        load();
      } catch { toast.error("Failed to update status"); }
    });
  };

  const handleSaveSteps = async () => {
    if (!bug || savingSteps) return;
    await run("steps", async () => {
      try {
        await opsBugsApi.update(bug.id, { steps_to_repro: stepsValue });
        toast.success("Steps saved");
        setEditingSteps(false);
        load();
      } catch { toast.error("Failed to save"); }
    });
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (!files.length || !bug || savingScreenshots) return;
    let uploaded = 0;
    await run("upload", async () => {
      try {
        for (const file of files) {
          try {
            const { data } = await opsBugsApi.uploadScreenshot(bug.id, file);
            if (!Array.isArray(data)) throw new Error("The server did not confirm the upload");
            screenshotRevision.current++;
            setBug(current => current?.id === bug.id ? { ...current, screenshots: data } : current);
            uploaded++;
          } catch (error) {
            toast.error(`${file.name}: ${errorMessage(error)}`);
          }
        }
      } finally {
        if (uploaded) toast.success(`${uploaded} screenshot${uploaded > 1 ? "s" : ""} added`);
      }
    });
  };

  const handleRemoveScreenshot = async (id: number) => {
    if (!bug || savingScreenshots) return;
    await run("remove", async () => {
      try {
        const { data } = await opsBugsApi.deleteScreenshot(bug.id, id);
        if (!Array.isArray(data)) throw new Error("The server did not confirm the removal");
        screenshotRevision.current++;
        setBug(current => current?.id === bug.id ? { ...current, screenshots: data } : current);
        toast.success("Screenshot removed");
      } catch (error) {
        toast.error(errorMessage(error));
      }
    });
  };

  const screenshots = bug?.screenshots ?? [];

  const timeline = bug ? [
    ...(bug.history ?? []).map(h => ({
      type: "status" as const,
      id: "h-" + h.id,
      text: h.description,
      by: h.done_by,
      at: h.created_at,
    })),
    ...(bug.comments ?? []).map(c => ({
      type: "comment" as const,
      id: "c-" + c.id,
      text: c.comment,
      by: c.added_by,
      at: c.created_at,
    })),
  ].sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime()) : [];
  // Oldest first like a conversation, with the comment box below: open on the newest page.
  const pagedTimeline = usePaged(timeline, undefined, { resetKey: bug?.id, fromEnd: true });

  if (loading && bug?.id !== Number(id)) return (
    <RecordDetailPage>
      <RecordProfileHeader backTo="/bugs" backLabel="Bugs" onBack={() => goBack("/bugs")} crumb="Bug" icon={Bug} title="Bug" loading />
      <Panel><Skeleton className="h-2 sm:h-7" /></Panel>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Panel title="Steps to Reproduce" icon={Bug}><Skeleton className="h-12" /></Panel>
          <Panel title="Screenshots" icon={ImageIcon}><Skeleton className="h-24" /></Panel>
          <Panel title="Activity & Comments" icon={MessageSquare}><Skeleton className="h-48" /></Panel>
        </div>
        <div className="space-y-4">
          <Panel title="Update Status"><Skeleton className="h-10" /></Panel>
          <Panel title="Details"><Skeleton className="h-48" /></Panel>
        </div>
      </div>
    </RecordDetailPage>
  );

  if (!bug || bug.id !== Number(id)) return <div className="p-8 text-muted-foreground">Bug not found</div>;

  const currentStatusIdx = statusOrder.indexOf(bug.status);

  return (
    <RecordDetailPage>
      <RecordProfileHeader
        backTo="/bugs" backLabel="Bugs" onBack={() => goBack("/bugs")} crumb={`Bug #${bug.id}`}
        icon={Bug} title={bug.description} eyebrow={`#${bug.id}`}
        status={<>
          <Badge className={cn("border text-xs", priorityStyles[bug.priority])}>{priorityLabels[bug.priority]}</Badge>
          <Badge className={cn("border capitalize text-xs flex items-center gap-1", statusStyles[bug.status])}>
            {statusIcon[bug.status]} {bug.status.replace("_", " ")}
          </Badge>
          <Badge variant="outline" className="text-xs capitalize">{bug.type.replace("_", " ")}</Badge>
        </>}
        subtitle={<>
          <Link to={`/projects/${bug.project_id}`} className="inline-flex items-center gap-1 text-primary hover:underline">
            <FolderKanban className="h-3.5 w-3.5" />{bug.project_name ?? "Unknown project"}
          </Link>
          {bug.module && <span>· {bug.module}</span>}
        </>}
        facts={[
          { icon: User, label: "Reported by", value: bug.reported_by },
          { icon: Calendar, label: "Opened", value: new Date(bug.created_at).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) },
          ...(bug.target_date ? [{ icon: Clock, label: "Target date", value: bug.target_date }] : []),
        ]}
        actions={<>
          <Button variant="outline" size="sm" onClick={() => navigate(`/bugs?project_id=${bug.project_id}`)}>
            <Bug className="h-3.5 w-3.5" /> All bugs in this project
          </Button>
          <Button variant="outline" size="sm" onClick={() => navigate(`/projects/${bug.project_id}`)}>
            <FolderKanban className="h-3.5 w-3.5" /> Go to project
          </Button>
        </>}
      />

      {/* Status progress bar */}
      <Panel className="relative">
        <RefreshLoader show={loading} />
        <div className="flex items-center gap-1">
          {statusOrder.map((s, idx) => {
            const done    = idx < currentStatusIdx;
            const current = idx === currentStatusIdx;
            return (
              <div key={s} className="flex-1 flex flex-col items-center gap-1">
                <div className={cn(
                  "w-full h-2 rounded-full transition-colors",
                  done ? "bg-success-foreground" : current ? "bg-primary" : "bg-muted",
                )} />
                <span className={cn(
                  "text-xs capitalize hidden sm:block",
                  current ? "text-primary font-medium" : "text-muted-foreground",
                )}>{s.replace("_", " ")}</span>
              </div>
            );
          })}
        </div>
      </Panel>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left — main content */}
        <div className="lg:col-span-2 space-y-4">
          <Panel
            title="Steps to Reproduce"
            icon={Bug}
            actions={
              !editingSteps
                ? <Button size="sm" variant="outline" onClick={() => { setStepsValue(bug.steps_to_repro ?? ""); setEditingSteps(true); }}>
                    <Pencil className="h-3.5 w-3.5 mr-1" />Edit
                  </Button>
                : <div className="flex gap-2">
                    <Button size="sm" onClick={handleSaveSteps} disabled={savingSteps}>
                      <BusyLabel busy={savingSteps} busyText="Saving…"><Check className="h-3.5 w-3.5" /> Save</BusyLabel>
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => { setEditingSteps(false); setStepsValue(bug.steps_to_repro ?? ""); }} disabled={savingSteps}>
                      Cancel
                    </Button>
                  </div>
            }
          >
            {editingSteps ? (
              <Textarea
                value={stepsValue}
                onChange={e => setStepsValue(e.target.value)}
                rows={6}
                placeholder={"1. Go to checkout\n2. Select UPI\n3. Let timer expire\n4. Expected: error shown — Actual: silent failure"}
                className="font-mono text-sm"
                autoFocus
              />
            ) : stepsValue ? (
              <pre className="text-sm text-card-foreground whitespace-pre-wrap font-sans leading-relaxed">
                {stepsValue}
              </pre>
            ) : (
              <div className="flex items-center justify-between text-sm text-muted-foreground py-2">
                <span>No steps added yet</span>
                <Button size="sm" variant="outline" onClick={() => { setStepsValue(bug.steps_to_repro ?? ""); setEditingSteps(true); }}>
                  <Plus className="h-3.5 w-3.5 mr-1" />Add Steps
                </Button>
              </div>
            )}
          </Panel>

          <Panel
            title={`Screenshots (${screenshots.length})`}
            icon={ImageIcon}
            actions={
              <>
                <Button size="sm" variant="outline" disabled={savingScreenshots} onClick={() => fileInputRef.current?.click()}>
                  <BusyLabel busy={uploadingScreenshots} busyText="Uploading…"><Upload className="h-3.5 w-3.5" /> Upload</BusyLabel>
                </Button>
                <input ref={fileInputRef} type="file" accept="image/jpeg,image/png,image/webp" multiple className="hidden" onChange={handleFileChange} />
              </>
            }
          >
            {screenshots.length === 0 ? (
              <button
                disabled={savingScreenshots}
                onClick={() => fileInputRef.current?.click()}
                className="w-full flex flex-col items-center justify-center h-24 rounded-lg border-2 border-dashed border-border text-muted-foreground text-sm hover:border-primary hover:text-primary transition-colors">
                <Upload className="h-6 w-6 mb-1 opacity-40" />
                Click to upload screenshots
              </button>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {screenshots.map(s => (
                  <div key={s.id} className="group relative aspect-video rounded-lg overflow-hidden border bg-muted">
                    <ScreenshotPreview bugId={bug.id} screenshot={s} />
                    <button
                      onClick={() => handleRemoveScreenshot(s.id)}
                      disabled={savingScreenshots}
                      className="absolute top-1 right-1 h-5 w-5 rounded-full bg-black/60 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity hover:bg-danger-foreground"
                      title="Remove">
                      <X className="h-3 w-3" />
                    </button>
                    <div className="absolute bottom-0 left-0 right-0 bg-black/50 text-white text-xs px-2 py-1 opacity-0 group-hover:opacity-100 transition-opacity truncate">
                      {s.uploaded_by || "Screenshot"}
                    </div>
                  </div>
                ))}
                <button
                  disabled={savingScreenshots}
                  onClick={() => fileInputRef.current?.click()}
                  className="aspect-video rounded-lg border-2 border-dashed border-border flex flex-col items-center justify-center text-muted-foreground hover:border-primary hover:text-primary transition-colors text-xs gap-1">
                  <Upload className="h-5 w-5" />
                  Add more
                </button>
              </div>
            )}
          </Panel>

          <Panel title={`Activity & Comments (${timeline.length})`} icon={MessageSquare}>
            <div className="space-y-4">
              {timeline.length === 0 && (
                <p className="text-sm text-muted-foreground text-center py-4">No activity yet</p>
              )}
              {pagedTimeline.pageItems.map(entry => (
                <div key={entry.id} className="flex gap-3">
                  <div className={cn(
                    "flex h-7 w-7 shrink-0 items-center justify-center rounded-full mt-0.5",
                    entry.type === "comment" ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground",
                  )}>
                    {entry.type === "comment"
                      ? <MessageSquare className="h-3.5 w-3.5" />
                      : <Clock className="h-3.5 w-3.5" />}
                  </div>
                  <div className="flex-1 min-w-0">
                    {entry.type === "comment" ? (
                      <div className="bg-muted/40 rounded-lg px-3 py-2.5">
                        <div className="flex justify-between items-center mb-1">
                          <span className="text-xs font-medium text-card-foreground">{entry.by || "Anonymous"}</span>
                          <span className="text-xs text-muted-foreground">
                            {new Date(entry.at).toLocaleDateString("en-IN", { day: "2-digit", month: "short" })}{" "}
                            {new Date(entry.at).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}
                          </span>
                        </div>
                        <p className="text-sm text-card-foreground whitespace-pre-wrap">{entry.text}</p>
                      </div>
                    ) : (
                      <div className="pt-0.5">
                        <p className="text-sm text-card-foreground">{entry.text}</p>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          {entry.by || "System"} · {new Date(entry.at).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              ))}
              {pagedTimeline.totalPages > 1 && (
                <PaginationBar page={pagedTimeline.page} totalPages={pagedTimeline.totalPages} total={pagedTimeline.total}
                  onPage={pagedTimeline.setPage} itemLabel="entry" itemLabelPlural="entries" />
              )}

              <div className="border-t pt-4 space-y-3">
                <div className="space-y-1.5">
                  <Label className="text-xs">Your name</Label>
                  <input
                    className="w-full px-3 py-1.5 text-sm border border-input rounded-md bg-background text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
                    placeholder="e.g. Founder / QA / Client"
                    value={author}
                    onChange={e => setAuthor(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">Add a comment</Label>
                  <Textarea
                    rows={3}
                    placeholder="Describe what you found, what was done, or ask a question…"
                    value={comment}
                    onChange={e => setComment(e.target.value)}
                    onKeyDown={e => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) handleSendComment(); }}
                  />
                  <p className="text-xs text-muted-foreground">Ctrl+Enter to submit</p>
                </div>
                <Button onClick={handleSendComment} disabled={sending || !comment.trim()} className="w-full">
                  <BusyLabel busy={sending} busyText="Adding…"><Send className="h-3.5 w-3.5" /> Add Comment</BusyLabel>
                </Button>
              </div>
            </div>
          </Panel>
        </div>

        {/* Right — metadata + actions */}
        <div className="space-y-4">
          <Panel title="Update Status">
            <div className="space-y-3">
              <Select value={newStatus} onValueChange={handleStatusChange} disabled={updatingStatus}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {["open","in_progress","fixed","retest","closed","wont_fix"].map(s => (
                    <SelectItem key={s} value={s} className="capitalize">{s.replace("_", " ")}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">Changing status logs it to the activity timeline.</p>
            </div>
          </Panel>

          <Panel title="Details">
            <div className="space-y-3 text-sm">
              {[
                ["Project",    <Link to={`/projects/${bug.project_id}`} className="text-primary hover:underline">{bug.project_name ?? "—"}</Link>],
                ["Module",     bug.module || "—"],
                ["Type",       <span className="capitalize">{bug.type.replace("_", " ")}</span>],
                ["Priority",   <Badge className={cn("border text-xs", priorityStyles[bug.priority])}>{priorityLabels[bug.priority]}</Badge>],
                ["Reported by",bug.reported_by || "—"],
                ["Developer",  bug.developer_name || "Unassigned"],
                ["QA",         bug.qa_name        || "Unassigned"],
                ["Target date",bug.target_date    || "—"],
                ["Opened",     new Date(bug.created_at).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })],
              ].map(([label, val]) => (
                <div key={String(label)} className="flex justify-between items-start gap-2">
                  <span className="text-muted-foreground shrink-0">{label}</span>
                  <span className="text-card-foreground text-right">{val as React.ReactNode}</span>
                </div>
              ))}
            </div>
          </Panel>

        </div>
      </div>
    </RecordDetailPage>
  );
}
