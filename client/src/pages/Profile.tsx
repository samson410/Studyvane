import { FormEvent, useState } from "react";
import { api, ApiError } from "../api";
import { useAuth } from "../auth";
import { useDirectory } from "../departments";
import { LEVELS, levelLabel, roleText } from "../format";
import { Alert, Button, Card, Chip, Field, Input, Select } from "../ui";

export default function Profile() {
  const { me, reload } = useAuth();
  const dir = useDirectory();
  const [fullName, setFullName] = useState(me?.full_name ?? "");
  const [departmentId, setDepartmentId] = useState(String(me?.department_id ?? ""));
  const [level, setLevel] = useState(String(me?.level ?? ""));
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  if (!me) return null;
  const faculties = dir.faculties[me.institution_id] ?? [];

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    setSaved(false);
    setBusy(true);
    try {
      await api("/users/me", "PATCH", { fullName, departmentId: Number(departmentId), level: Number(level) });
      await reload();
      setSaved(true);
    } catch (err: any) {
      setError(err instanceof ApiError ? err.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-xl">
      <h1 className="text-3xl font-medium">Your profile</h1>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <Chip tone="brown">{roleText(me)}</Chip>
        <span className="text-sm text-muted">{me.email}</span>
      </div>
      <Card className="mt-6">
        <form onSubmit={submit} className="space-y-4">
          {error && <Alert>{error}</Alert>}
          {saved && <Alert tone="good">Saved.</Alert>}
          <Field label="Full name">
            <Input required value={fullName} onChange={(e) => setFullName(e.target.value)} />
          </Field>
          <Field label="Department">
            <Select required value={departmentId} onChange={(e) => setDepartmentId(e.target.value)}>
              {faculties.map((fac) => (
                <optgroup key={fac.id} label={fac.name}>
                  {fac.departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </optgroup>
              ))}
            </Select>
          </Field>
          <Field label="Level" hint="Update this when you move up a level.">
            <Select required value={level} onChange={(e) => setLevel(e.target.value)}>
              {LEVELS.map((n) => <option key={n} value={n}>{levelLabel(n)}</option>)}
            </Select>
          </Field>
          <Button type="submit" disabled={busy}>{busy ? "Saving…" : "Save changes"}</Button>
        </form>
      </Card>
    </div>
  );
}
