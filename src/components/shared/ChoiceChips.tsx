import { useId } from "react";

export function ChoiceChips({
  options, value, onChange, label, id, disabled, className,
}: {
  options: ReadonlyArray<{ value: string | number; label: string }>;
  value: string;
  onChange: (value: string) => void;
  label: string;
  id?: string;
  disabled?: boolean;
  className?: string;
}) {
  const name = useId();
  return (
    <fieldset id={id} disabled={disabled} className={className} data-choice-chips="">
      <legend className="sr-only">{label}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((option) => (
          <label key={option.value} className="relative">
            <input type="radio" className="peer sr-only" name={name} value={option.value}
              checked={value === String(option.value)} onChange={(event) => onChange(event.target.value)} />
            <span data-choice-chip="" className="inline-flex min-h-9 cursor-pointer items-center rounded-md border border-input px-3 py-1.5 text-sm
              hover:bg-muted peer-checked:border-primary peer-checked:bg-primary/10 peer-checked:font-medium peer-checked:text-primary
              peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2 peer-disabled:cursor-not-allowed peer-disabled:opacity-50">
              {option.label}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
