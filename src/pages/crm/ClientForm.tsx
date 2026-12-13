import { useNavigate, useParams } from "react-router-dom";
import { List, UserRound, UserRoundPlus } from "lucide-react";
import { RecordFormPage } from "@/components/shared/RecordFormPage";
import { SavingButton } from "@/components/shared/SavingButton";
import { LoadError } from "@/components/shared/LoadError";
import { Button } from "@/components/ui/button";
import { useGoBack } from "@/hooks/useGoBack";
import { ClientFields } from "./components/ClientFields";
import { useClientForm } from "./components/useClientForm";

/** New client (/clients/new) and edit client (/clients/:id/edit). */
export default function ClientForm() {
  const { id } = useParams();
  const editing = id ? Number(id) : null;
  const navigate = useNavigate();
  const { goBack, goUp } = useGoBack();
  const state = useClientForm(editing);
  const { form, saving, ready, loadError, retry } = state;

  const save = async () => {
    const client = await state.save();
    if (!client) return;
    if (editing) goBack(`/clients/${editing}`);
    else navigate(`/clients/${client.id}`, { replace: true });
  };

  return (
    <RecordFormPage
      icon={editing ? UserRound : UserRoundPlus}
      title={editing ? "Edit client" : "New client"}
      description={editing ? form.name || undefined : "A customer the team is working with"}
      backLabel="Clients"
      onBack={() => goBack(editing ? `/clients/${editing}` : "/clients")}
      actions={<Button variant="outline" onClick={() => goUp("/clients")}><List className="h-4 w-4" /> View clients</Button>}
      footer={<>
        <SavingButton type="button" saving={saving} onClick={() => void save()} disabled={!ready} label={editing ? "Save changes" : "Add client"} />
        <Button variant="outline" onClick={() => goBack(editing ? `/clients/${editing}` : "/clients")}>Cancel</Button>
      </>}
    >
      {loadError ? <LoadError message={loadError} retry={retry} /> : <ClientFields editing={editing !== null} state={state} />}
    </RecordFormPage>
  );
}
