import { FormEvent, useEffect, useState } from "react";
import { Navigate } from "react-router-dom";
import { api, ApiError } from "../api";
import { useAuth } from "../auth";
import { useDirectory } from "../departments";
import { LEVELS, levelLabel, ROLE_LABEL, timeAgo } from "../format";
import { Alert, Button, Card, Chip, cx, Field, Input, Select, Textarea } from "../ui";

type Req = { id: number; requested_role: string; status: "pending" | "approved" | "rejected"; review_note: string | null; created_at: string; reviewed_at: string | null };
const tone = { pending: "neutral", approved: "good", rejected: "bad" } as const;

export default function RequestAccess() {
  const { me, reload } = useAuth();
  const dir = useDirectory();
  const [role, setRole] = useState<"course_rep" | "lecturer">("course_rep");
  const [f, setF] = useState({
    phone: "", departmentId: "", level: "", position: "rep", appointedBy: "", referee: "", title: "", courses: "", staffEmail: "", consent: false,
  });
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [history, setHistory] = useState<Req[]>([]);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((s) => ({ ...s, [k]: e.target.value }));

  const loadHistory = () => api<Req[]>("/access-requests/mine").then(setHistory).catch(() => {});
  useEffect(() => { loadHistory(); }, [me?.has_pending_request]);
  // start from the student's own department and level
  useEffect(() => {
    if (me) setF((s) => ({ ...s, departmentId: s.departmentId || String(me.department_id ?? ""), level: s.level || String(me.level ?? "") }));
  }, [me]);

  if (!me) return null;
  if (me.role !== "student") return <Navigate to="/" replace />;
  const faculties = dir.faculties[me.institution_id] ?? [];

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    setFieldErrors({});
    setBusy(true);
    const common = { requestedRole: role, phone: f.phone, consent: f.consent, departmentId: Number(f.departmentId) };
    const body = role === "course_rep"
      ? { ...common, level: Number(f.level), position: f.position, appointedBy: f.appointedBy, referee: f.referee }
      : { ...common, title: f.title, courses: f.courses, ...(f.staffEmail && { staffEmail: f.staffEmail }) };
    try {
      await api("/access-requests", "POST", body);
      await reload();
    } catch (err: any) {
      if (err instanceof ApiError && err.status === 400 && Object.keys(err.fields).length) {
        setFieldErrors(err.fields);
        setError("Please check the highlighted fields.");
      } else setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="text-3xl font-medium">Request staff access</h1>
      <p className="mt-2 text-sm text-muted">
        Lecturers and class reps can manage courses and notes. Tell us about your role; we review every request and may contact you on WhatsApp to confirm.
      </p>

      {me.has_pending_request ? (
        <Card className="mt-6">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-lg font-medium">Your request is under review</h2>
            <Chip>Pending</Chip>
          </div>
          <p className="mt-2 text-sm text-muted">You can send a new one once this is decided.</p>
        </Card>
      ) : (
        <form onSubmit={submit} className="mt-6 space-y-5">
          <div role="tablist" aria-label="Role" className="grid grid-cols-2 gap-1 rounded-xl bg-soft p-1">
            {(["course_rep", "lecturer"] as const).map((r) => (
              <button
                key={r} type="button" role="tab" aria-selected={role === r} onClick={() => setRole(r)}
                className={cx("rounded-lg px-3 py-2 text-sm font-medium transition", role === r ? "bg-surface text-foreground shadow-sm" : "text-muted hover:text-foreground")}
              >
                {r === "course_rep" ? "Class rep" : "Lecturer"}
              </button>
            ))}
          </div>

          {error && <Alert>{error}</Alert>}

          <Card className="space-y-4">
            <Field label="WhatsApp / phone number" hint="We may message you here to confirm your role. Only admins can see it." error={fieldErrors.phone}>
              <Input type="tel" required autoComplete="tel" value={f.phone} onChange={set("phone")} placeholder="0803 123 4567" />
            </Field>
            <Field label={role === "course_rep" ? "Department you represent" : "Your department"} error={fieldErrors.departmentId}>
              <Select required value={f.departmentId} onChange={set("departmentId")}>
                <option value="">Choose a department</option>
                {faculties.map((fac) => (
                  <optgroup key={fac.id} label={fac.name}>
                    {fac.departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                  </optgroup>
                ))}
              </Select>
            </Field>

            {role === "course_rep" ? (
              <>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Level you represent" error={fieldErrors.level}>
                    <Select required value={f.level} onChange={set("level")}>
                      <option value="">Choose a level</option>
                      {LEVELS.map((n) => <option key={n} value={n}>{levelLabel(n)}</option>)}
                    </Select>
                  </Field>
                  <Field label="Position">
                    <Select value={f.position} onChange={set("position")}>
                      <option value="rep">Class rep</option>
                      <option value="assistant">Assistant class rep</option>
                    </Select>
                  </Field>
                </div>
                <Field label="Who appointed or elected you?" hint="For example: elected by the class in October, appointed by the HOD." error={fieldErrors.appointedBy}>
                  <Input required value={f.appointedBy} onChange={set("appointedBy")} />
                </Field>
                <Field label="A lecturer who can confirm this" hint="Their name and phone number." error={fieldErrors.referee}>
                  <Input required value={f.referee} onChange={set("referee")} placeholder="Dr Ade, 0803 000 0000" />
                </Field>
              </>
            ) : (
              <>
                <Field label="Title" error={fieldErrors.title}>
                  <Input required value={f.title} onChange={set("title")} placeholder="Dr., Mr., Prof." />
                </Field>
                <Field label="Courses you teach" error={fieldErrors.courses}>
                  <Textarea required value={f.courses} onChange={set("courses")} placeholder="CSC 301 Operating Systems, CSC 305 Databases" />
                </Field>
                <Field label="University staff email (optional)" hint="If you have one, it helps us confirm you faster." error={fieldErrors.staffEmail}>
                  <Input type="email" value={f.staffEmail} onChange={set("staffEmail")} />
                </Field>
              </>
            )}
          </Card>

          <p className="rounded-xl bg-soft px-4 py-3 text-sm text-muted">
            Document uploads (such as screenshots as a class rep) are coming soon. For now, we'll confirm with you and your referee directly.
          </p>

          <label className="flex items-start gap-3 text-sm">
            <input type="checkbox" required checked={f.consent} onChange={(e) => setF((s) => ({ ...s, consent: e.target.checked }))} className="mt-0.5 h-4 w-4 accent-[var(--primary)]" />
            <span className="text-muted">I agree that Studyvane may use these details to verify my role and contact me about this request.</span>
          </label>
          <Button type="submit" disabled={busy}>{busy ? "Sending…" : "Send request"}</Button>
        </form>
      )}

      {history.length > 0 && (
        <section className="mt-10">
          <h2 className="mb-3 text-lg font-medium">Your requests</h2>
          <div className="space-y-3">
            {history.map((r) => (
              <Card key={r.id} className="!p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-medium">{ROLE_LABEL[r.requested_role]} · {timeAgo(r.created_at)}</span>
                  <Chip tone={tone[r.status]}>{r.status[0].toUpperCase() + r.status.slice(1)}</Chip>
                </div>
                {r.review_note && <p className="mt-2 text-sm text-muted">Note from the reviewer: {r.review_note}</p>}
              </Card>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
