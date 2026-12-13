import { useId } from "react";
import { Building2, Hash, Mail, Megaphone, Phone, StickyNote, UserRound } from "lucide-react";
import { FormLayout, FormSectionCard, IconInput } from "@/components/shared/RecordFormPage";
import { Field, NativeSelect } from "@/components/shared/Field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { HEALTH_OPTIONS } from "./crm";
import type { useClientForm } from "./useClientForm";

export function ClientFields({ editing, state }: { editing: boolean; state: ReturnType<typeof useClientForm> }) {
  const { form, pitches, errors, set } = state;
  const prefix = useId();

  return (
    <FormLayout
      main={<>
        <FormSectionCard icon={UserRound} title="Client" description="Who they are and how to reach them">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Client ID" htmlFor={`${prefix}-client_code`} error={errors.client_code}
              hint={editing ? "Must be unique" : "Leave blank for the next number"}>
              <IconInput icon={Hash}><Input id={`${prefix}-client_code`} className="font-mono uppercase" placeholder={editing ? "" : "Automatic"} value={form.client_code} onChange={(e) => set("client_code", e.target.value)} /></IconInput>
            </Field>
            <Field label="Client name" htmlFor={`${prefix}-name`} required error={errors.name} hint="The person you deal with">
              <IconInput icon={UserRound}><Input id={`${prefix}-name`} placeholder="e.g. Mukunthan K" value={form.name} onChange={(e) => set("name", e.target.value)} autoFocus={!editing} /></IconInput>
            </Field>
            <Field label="Company" htmlFor={`${prefix}-company`} hint="Optional">
              <IconInput icon={Building2}><Input id={`${prefix}-company`} placeholder="e.g. EcoSudar" value={form.company} onChange={(e) => set("company", e.target.value)} /></IconInput>
            </Field>
            <Field label="Phone" htmlFor={`${prefix}-phone`}>
              <IconInput icon={Phone}><Input id={`${prefix}-phone`} placeholder="+91 98765 43210" value={form.phone} onChange={(e) => set("phone", e.target.value)} /></IconInput>
            </Field>
            <Field label="Email" htmlFor={`${prefix}-email`}>
              <IconInput icon={Mail}><Input id={`${prefix}-email`} type="email" placeholder="email@company.com" value={form.email} onChange={(e) => set("email", e.target.value)} /></IconInput>
            </Field>
            <Field label="Handled by" htmlFor={`${prefix}-owner`} hint="Who at Kynetropo handles this client">
              <Input id={`${prefix}-owner`} value={form.owner} onChange={(e) => set("owner", e.target.value)} />
            </Field>
            <Field label="Health">
              <NativeSelect variant="chips" ariaLabel="Health" value={form.health} options={HEALTH_OPTIONS} onChange={(v) => set("health", v)} />
            </Field>
          </div>
        </FormSectionCard>
        <FormSectionCard icon={StickyNote} tone="violet" title="Why they came to us" description="Carried over from sales when a lead is converted">
          <div className="grid grid-cols-1 gap-4">
            <Field label="Software they use now" htmlFor={`${prefix}-current_software`}>
              <Input id={`${prefix}-current_software`} placeholder="Tally, spreadsheets, nothing yet…" value={form.current_software} onChange={(e) => set("current_software", e.target.value)} />
            </Field>
            <Field label="Why they came to us" htmlFor={`${prefix}-switch_reason`}>
              <Textarea id={`${prefix}-switch_reason`} rows={2} placeholder="What is not working for them today, or what they are trying to do" value={form.switch_reason} onChange={(e) => set("switch_reason", e.target.value)} />
            </Field>
            <Field label="Notes" htmlFor={`${prefix}-notes`}>
              <Textarea id={`${prefix}-notes`} rows={3} placeholder="Any context" value={form.notes} onChange={(e) => set("notes", e.target.value)} />
            </Field>
          </div>
        </FormSectionCard>
      </>}
      side={
        <FormSectionCard icon={Megaphone} tone="amber" title="Source" description="Where this client came from">
          <div className="grid grid-cols-1 gap-4">
            <Field label="Pitch event" htmlFor={`${prefix}-pitch`} hint="Counts this client in the event's leads, revenue and ROI under Growth → Pitches">
              <NativeSelect id={`${prefix}-pitch`} value={form.source_pitch_id} placeholder="Not from a pitch event"
                options={pitches.map((p) => ({ value: p.id, label: `${p.name} (${p.date})` }))}
                onChange={(v) => {
                  set("source_pitch_id", v);
                  const p = pitches.find((x) => String(x.id) === v);
                  // The source text follows the event, unless something else was typed.
                  if (p && (!form.source.trim() || pitches.some((x) => x.name === form.source))) set("source", p.name);
                }} />
            </Field>
            <Field label="Source" htmlFor={`${prefix}-source`}>
              <Input id={`${prefix}-source`} placeholder="Referral, YES Meet…" value={form.source} onChange={(e) => set("source", e.target.value)} />
            </Field>
          </div>
        </FormSectionCard>
      }
    />
  );
}
