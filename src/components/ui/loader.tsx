/* eslint-disable react-refresh/only-export-components */
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

const PRIORITY = { page: 0, section: 1, skeleton: 2, refresh: 3, action: 4 };
type LoaderKind = keyof typeof PRIORITY;
type VisibleLoader = { element: HTMLElement; kind: LoaderKind };
const visible = new Map<HTMLElement, VisibleLoader>();
const listeners = new Set<() => void>();
let active: HTMLElement | null = null;

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function syncActive() {
  let first: VisibleLoader | undefined;
  for (const entry of visible.values()) {
    if (!first || PRIORITY[entry.kind] < PRIORITY[first.kind] ||
        (entry.kind === first.kind && (entry.element.compareDocumentPosition(first.element) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0)) {
      first = entry;
    }
  }
  const next = first?.element ?? null;
  if (active === next) return;
  active = next;
  listeners.forEach((listener) => listener());
}

export function useLoaderDelay(ms: number) {
  const [elapsed, setElapsed] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setElapsed(true), ms);
    return () => window.clearTimeout(timer);
  }, [ms]);
  return elapsed;
}

const SIZE = { xs: "size-3.5", sm: "size-4", md: "size-5", lg: "size-8", xl: "size-10" } as const;

export function Loader({
  size = "sm", label = "Loading", decorative = false, className, kind = "action", phoneClassName,
}: {
  size?: keyof typeof SIZE;
  label?: string;
  decorative?: boolean;
  className?: string;
  kind?: LoaderKind;
  /** Retains the existing Lucide spinner where this control is shared with the phone app. */
  phoneClassName?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const moving = useSyncExternalStore(subscribe, () => !!ref.current && active === ref.current, () => false);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const update = (shown: boolean) => {
      if (shown) visible.set(element, { element, kind });
      else visible.delete(element);
      syncActive();
    };
    const observer = typeof IntersectionObserver === "undefined" ? null :
      new IntersectionObserver(([entry]) => update(!!entry?.isIntersecting));
    if (observer) observer.observe(element);
    else update(true);
    return () => {
      observer?.disconnect();
      update(false);
    };
  }, [kind]);

  const quiet = kind === "skeleton" && !moving;
  return (
    <>
      <span
        ref={ref}
        className={cn("ui-loader", SIZE[size], moving && "ui-loader-moving", quiet && "invisible", className)}
        {...(decorative || quiet ? { "aria-hidden": true } : { role: "status" })}
      >
        <i aria-hidden="true" /><i aria-hidden="true" /><i aria-hidden="true" />
        {!decorative && !quiet && <span className="sr-only">{label}</span>}
      </span>
      {phoneClassName && <Loader2 aria-hidden="true" className={cn("hidden phone-skin:inline-block phone-skin:animate-spin", phoneClassName)} />}
    </>
  );
}

export function PageLoader({ fullScreen = false, label = "Loading" }: { fullScreen?: boolean; label?: string }) {
  return (
    <div className={cn("flex w-full items-center justify-center", fullScreen ? "h-screen bg-background" : "min-h-[50vh] phone-skin:h-screen phone-skin:bg-background")}>
      <Loader kind="page" size="xl" label={label} />
      <div className="hidden flex-col items-center gap-3 phone-skin:flex">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
        <p className="text-sm text-muted-foreground">{label}…</p>
      </div>
    </div>
  );
}

export function SectionLoader({ label, className }: { label?: string; className?: string }) {
  const shown = useLoaderDelay(300);
  return (
    <div className={cn("grid w-full min-h-28 place-items-center py-4", className)} aria-busy="true">
      {shown && <Loader kind="section" size="lg" label={label} />}
    </div>
  );
}

export function TableLoaderRow({ colSpan, label, className }: { colSpan: number; label?: string; className?: string }) {
  return <tr><td colSpan={colSpan}><SectionLoader label={label} className={className} /></td></tr>;
}

export function RefreshLoader({ show, className }: { show: boolean; className?: string }) {
  return show ? <LateRefresh className={className} /> : null;
}

function LateRefresh({ className }: { className?: string }) {
  const shown = useLoaderDelay(1000);
  return shown ? (
    <span className={cn("pointer-events-none absolute right-2 top-2 z-10 flex", className)}>
      <Loader kind="refresh" label="Refreshing" />
    </span>
  ) : null;
}

export function BusyLabel({ busy, children, busyText, phoneClassName }: {
  busy: boolean; children: ReactNode; busyText?: string; phoneClassName?: string;
}) {
  return (
    <>
      <span className="grid items-center justify-items-center phone-skin:hidden [&>*]:col-start-1 [&>*]:row-start-1">
        <span className={cn("inline-flex items-center gap-2", busy && "invisible")} aria-hidden={busy || undefined}>{children}</span>
        <span className={cn("inline-flex items-center gap-2", !busy && "invisible")} aria-hidden={!busy || undefined}>
          {busy ? <Loader label={busyText ?? "Working"} decorative={!!busyText} /> : <span className="size-4" />}
          {busyText}
        </span>
      </span>
      {phoneClassName && (busy ? (
        <span className="hidden items-center phone-skin:inline-flex">
          <Loader decorative phoneClassName={phoneClassName} />{busyText ?? children}
        </span>
      ) : <span className="hidden phone-skin:contents">{children}</span>)}
    </>
  );
}
