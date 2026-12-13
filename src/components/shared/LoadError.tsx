import { Button } from "@/components/ui/button";

export function LoadError({ message, retry }: { message: string; retry: () => void }) {
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-lg border bg-card p-4 text-sm">
      <p role="alert" className="text-destructive">{message}</p>
      <Button type="button" variant="outline" size="sm" onClick={retry}>Retry</Button>
    </div>
  );
}
