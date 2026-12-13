import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { SavingButton } from "@/components/shared/SavingButton";
import type { OpsClient } from "@/types/ops";
import { ClientFields } from "./ClientFields";
import { useClientForm } from "./useClientForm";

export function ClientCreateDialog({ open, term, onClose, onSaved, onCloseAutoFocus }: {
  open: boolean;
  term: string;
  onClose: () => void;
  onSaved: (client: OpsClient) => void;
  onCloseAutoFocus: (event: Event) => void;
}) {
  const state = useClientForm(null, term);

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next && !state.saving) onClose(); }}>
      <DialogContent className="max-w-5xl" onCloseAutoFocus={onCloseAutoFocus} onInteractOutside={(event) => event.preventDefault()}>
        <DialogHeader>
          <DialogTitle>New client</DialogTitle>
          <DialogDescription>Add a client and select it for this project.</DialogDescription>
        </DialogHeader>
        <form className="record-form space-y-4" onSubmit={async (event) => {
          event.preventDefault();
          event.stopPropagation();
          const client = await state.save();
          if (client) onSaved(client);
        }}>
          <ClientFields editing={false} state={state} />
          <div data-form-actions="" className="flex flex-wrap items-center gap-2">
            <SavingButton saving={state.saving} label="Add client" />
            <Button type="button" variant="outline" disabled={state.saving} onClick={onClose}>Cancel</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
