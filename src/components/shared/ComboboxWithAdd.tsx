import { useId, useRef, useState, type ReactNode } from "react";
import { Plus } from "lucide-react";
import { RecordCombobox } from "@/components/shared/RecordCombobox";

export function ComboboxWithAdd<T extends { id: number | string }>({
  noun, onCreated, renderCreate, ...picker
}: Omit<React.ComponentProps<typeof RecordCombobox>, "action" | "triggerRef"> & {
  noun: string;
  onCreated: (record: T) => void;
  renderCreate: (props: { open: boolean; term: string; onClose: () => void; onSaved: (record: T) => void; onCloseAutoFocus: (event: Event) => void }) => ReactNode;
}) {
  const [term, setTerm] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const fallbackId = useId();
  const close = () => setOpen(false);

  return (
    <>
      <RecordCombobox {...picker} id={picker.id ?? fallbackId} triggerRef={trigger}
        action={{ label: `Add new ${noun}`, icon: <Plus className="h-4 w-4" />, onSelect: (text) => { setTerm(text.trim()); setOpen(true); } }} />
      {term !== null && renderCreate({
        open,
        term,
        onClose: close,
        onSaved: (record) => {
          onCreated(record);
          picker.onChange(String(record.id));
          close();
        },
        onCloseAutoFocus: (event: Event) => {
          event.preventDefault();
          setTerm(null);
          trigger.current?.focus();
        },
      })}
    </>
  );
}
