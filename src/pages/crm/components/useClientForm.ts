import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { opsClientsApi, opsPitchesApi } from "@/lib/api/ops";
import { errorMessage } from "@/lib/api/errors";
import type { OpsPitch } from "@/types/ops";
import { useEditLoad } from "@/hooks/useEditLoad";

const EMPTY = {
  client_code: "",
  name: "",
  company: "",
  phone: "",
  email: "",
  owner: "",
  health: "green" as "green" | "yellow" | "red",
  source: "",
  source_pitch_id: "",
  current_software: "",
  switch_reason: "",
  notes: "",
};

export function useClientForm(editing: number | null, initialName = "") {
  const [form, setForm] = useState({ ...EMPTY, name: initialName });
  const [pitches, setPitches] = useState<OpsPitch[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    opsPitchesApi.list().then((r) => setPitches(r.data ?? [])).catch(() => undefined);
  }, []);

  const applyRecord = useCallback((c: Awaited<ReturnType<typeof opsClientsApi.get>>["data"]) => {
    setForm({
      client_code: c.client_code ?? "",
      name: c.name,
      company: c.company ?? "",
      phone: c.phone ?? "",
      email: c.email ?? "",
      owner: c.owner ?? "",
      health: c.health,
      source: c.source ?? "",
      source_pitch_id: c.source_pitch_id ? String(c.source_pitch_id) : "",
      current_software: c.current_software ?? "",
      switch_reason: c.switch_reason ?? "",
      notes: c.notes ?? "",
    });
  }, []);
  const { ready, error: loadError, retry } = useEditLoad(editing, opsClientsApi.get, applyRecord);

  const set = (k: keyof typeof EMPTY, v: string) => setForm((f) => ({ ...f, [k]: v }));

  const save = async () => {
    if (!ready || saving) return;
    const local: Record<string, string> = {};
    if (!form.name.trim()) local.name = "Name is required";
    if (editing && !form.client_code.trim()) local.client_code = "Client ID cannot be empty";
    setErrors(local);
    if (Object.keys(local).length) return;
    setSaving(true);
    try {
      const body = {
        ...form,
        client_code: form.client_code.trim() || undefined, // blank on a new client: the next number
        source_pitch_id: form.source_pitch_id ? Number(form.source_pitch_id) : null,
      };
      const res = editing ? await opsClientsApi.update(editing, body) : await opsClientsApi.create(body);
      if (!editing && (!Number.isInteger(Number(res.data?.id)) || Number(res.data.id) <= 0)) {
        throw new Error("The API did not return a valid client ID");
      }
      toast.success(editing ? "Client updated" : `Client ${res.data.client_code ?? ""} added`);

      return res.data;
    } catch (e) {
      const message = errorMessage(e);
      if (/Client ID/i.test(message)) setErrors({ client_code: message });
      toast.error(message);
    } finally {
      setSaving(false);
    }
  };

  return { form, pitches, errors, ready, loadError, retry, saving, save, set };
}
