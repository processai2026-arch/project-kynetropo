import { cn } from "@/lib/utils";
import { Loader, useLoaderDelay } from "@/components/ui/loader";

function Skeleton({ className, indicator = true, children, ...props }: React.HTMLAttributes<HTMLDivElement> & { indicator?: boolean }) {
  return (
    <div className={cn("relative rounded-md bg-muted phone-skin:animate-pulse", className)} {...props}>
      {children}
      {indicator && <SkeletonIndicator />}
    </div>
  );
}

function SkeletonIndicator() {
  const shown = useLoaderDelay(300);
  if (!shown) return null;
  return (
    <span className="pointer-events-none absolute inset-0 grid place-items-center">
      <Loader kind="skeleton" />
    </span>
  );
}

export { Skeleton };
