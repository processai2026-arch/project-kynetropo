import type { ReactNode } from "react";
import { Label } from "@/components/ui/label";
import { RecordCombobox, type ComboOption } from "@/components/shared/RecordCombobox";
import { cn } from "@/lib/utils";
import { ChoiceChips } from "@/components/shared/ChoiceChips";

/** Label + control + server/field error, the mpTV-erp field wrapper. */
export function Field({
  label,
  htmlFor,
  error,
  hint,
  required,
  className,
  children,
}: {
  label: string;
  htmlFor?: string;
  error?: string | null;
  hint?: ReactNode;
  required?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={cn("space-y-1.5", className)}>
      <Label htmlFor={htmlFor} className="text-sm text-muted-foreground">
        {label} {required && <span className="text-destructive">*</span>}
      </Label>
      {children}
      {error ? <p className="text-xs text-destructive">{error}</p> : hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

/** Read-only label/value pair for detail cards. */
export function Info({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <div className={cn("min-w-0", className)}>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-sm text-card-foreground mt-0.5 break-words">{children ?? "—"}</dd>
    </div>
  );
}

/** Searchable record picker, with a radio group for short fixed choices. */
export function NativeSelect({
  value,
  onChange,
  options,
  placeholder,
  id,
  disabled,
  className,
  variant,
  ariaLabel,
}: {
  value: string | number | null | undefined;
  onChange: (value: string) => void;
  options: ReadonlyArray<{ value: string | number; label: string }>;
  placeholder?: string;
  id?: string;
  disabled?: boolean;
  className?: string;
} & ({ variant?: "dropdown"; ariaLabel?: never } | { variant: "chips"; ariaLabel: string })) {
  const current = value === null || value === undefined ? "" : String(value);
  if (variant === "chips") {
    return <ChoiceChips id={id} label={ariaLabel} value={current} options={options} onChange={onChange} disabled={disabled} className={className} />;
  }
  const items: ComboOption[] = [
    // As the native list had it: the placeholder row takes the choice back to empty.
    ...(placeholder !== undefined && current !== "" ? [{ value: "", label: placeholder }] : []),
    ...options.map((o) => ({ value: String(o.value), label: o.label })),
  ];
  return (
    <RecordCombobox id={id} value={current} options={items} placeholder={placeholder ?? "Choose…"} disabled={disabled}
      className={className} onChange={onChange} searchable={options.length > 6} searchPlaceholder="Type to search…" />
  );
}

export default Field;
