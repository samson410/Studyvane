import { FormEvent, useEffect, useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { ApiError } from "../api";
import { useAuth } from "../auth";
import { useDirectory } from "../departments";
import { LEVELS, levelLabel } from "../format";
import { Alert, Button, cx, Field, Input, Select, Spinner } from "../ui";
import AuthLayout from "./AuthLayout";

const rules = [
  { label: "At least 8 characters", ok: (p: string) => p.length >= 8 },
  { label: "A lowercase letter", ok: (p: string) => /[a-z]/.test(p) },
  { label: "An uppercase letter", ok: (p: string) => /[A-Z]/.test(p) },
  { label: "A number", ok: (p: string) => /\d/.test(p) },
];

export default function Signup() {
  const { me, loading, signup } = useAuth();
  const navigate = useNavigate();
  const dir = useDirectory();
  const [f, setF] = useState({ fullName: "", email: "", password: "", institutionId: "", departmentId: "", level: "" });
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((s) => ({ ...s, [k]: e.target.value }));

  // with one institution there is nothing to choose
  useEffect(() => {
    if (dir.institutions.length === 1 && !f.institutionId) setF((s) => ({ ...s, institutionId: String(dir.institutions[0].id) }));
  }, [dir.institutions, f.institutionId]);

  if (loading) return <Spinner />;
  if (me) return <Navigate to="/" replace />;
  const faculties = dir.faculties[Number(f.institutionId)] ?? [];

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    setFieldErrors({});
    setBusy(true);
    try {
      await signup({
        fullName: f.fullName, email: f.email, password: f.password,
        institutionId: Number(f.institutionId), departmentId: Number(f.departmentId), level: Number(f.level),
      });
      navigate("/");
    } catch (err: any) {
      if (err instanceof ApiError && err.status === 400) {
        setFieldErrors(err.fields);
        setError(Object.keys(err.fields).length ? "" : err.message);
      } else {
        setError(err instanceof ApiError && err.status === 409 ? "That email is already registered. Try logging in." : err.message);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthLayout
      title="Create your account"
      subtitle="Everyone starts as a student. Lecturers and class reps request staff access after signing up."
      footer={<>Already have an account? <Link to="/login" className="font-medium text-foreground underline underline-offset-4">Log in</Link></>}
    >
      <form onSubmit={submit} className="space-y-4">
        {error && <Alert>{error}</Alert>}
        <Field label="Full name" error={fieldErrors.fullName}>
          <Input required autoComplete="name" value={f.fullName} onChange={set("fullName")} placeholder="Adeola Johnson" />
        </Field>
        <Field label="Email" error={fieldErrors.email}>
          <Input type="email" required autoComplete="email" value={f.email} onChange={set("email")} placeholder="you@example.com" />
        </Field>
        <div>
          <Field label="Password" error={fieldErrors.password}>
            <Input type="password" required autoComplete="new-password" value={f.password} onChange={set("password")} />
          </Field>
          <ul className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
            {rules.map((r) => {
              const ok = r.ok(f.password);
              return (
                <li key={r.label} className={cx("flex items-center gap-1.5", ok ? "text-success" : "text-muted")}>
                  <span aria-hidden="true">{ok ? "✓" : "○"}</span>{r.label}
                </li>
              );
            })}
          </ul>
          <p className="mt-1.5 text-xs text-muted">Common passwords and ones containing your name or email are not accepted.</p>
        </div>
        {dir.institutions.length > 1 && (
          <Field label="University">
            <Select required value={f.institutionId} onChange={(e) => setF((s) => ({ ...s, institutionId: e.target.value, departmentId: "" }))}>
              <option value="">Choose your university</option>
              {dir.institutions.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
            </Select>
          </Field>
        )}
        {dir.institutions.length === 1 && <p className="rounded-xl bg-soft px-3.5 py-2.5 text-sm text-muted">{dir.institutions[0].name}</p>}
        <Field label="Department" error={fieldErrors.departmentId}>
          <Select required value={f.departmentId} onChange={set("departmentId")} disabled={!faculties.length}>
            <option value="">{dir.ready ? "Choose your department" : "Loading…"}</option>
            {faculties.map((fac) => (
              <optgroup key={fac.id} label={fac.name}>
                {fac.departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </optgroup>
            ))}
          </Select>
        </Field>
        <Field label="Level" error={fieldErrors.level}>
          <Select required value={f.level} onChange={set("level")}>
            <option value="">Choose your level</option>
            {LEVELS.map((n) => <option key={n} value={n}>{levelLabel(n)}</option>)}
          </Select>
        </Field>
        <Button type="submit" disabled={busy} className="w-full">{busy ? "Creating account…" : "Create account"}</Button>
      </form>
    </AuthLayout>
  );
}
