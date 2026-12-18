import { useCallback, useEffect, useState } from "react";
import { api, ApiError } from "../api";
import { useAuth } from "../auth";
import { useDirectory } from "../departments";
import { LEVELS, levelLabel, ROLE_LABEL, timeAgo } from "../format";
import { Alert, Button, Card, Chip, cx, Field, Select, Spinner, Textarea } from "../ui";

type Row = {
  id: number; status: string; requested_role: "course_rep" | "lecturer"; phone: string; answers: any; review_note: string | null;
  created_at: string; reviewed_at: string | null; whatsapp_link: string;
  user_id: number; full_name: string; email: string; profile_level: number | null; profile_department: string | null;
};
const TABS = ["pending", "approved", "rejected"] as const;

function RequestCard({ r, onDone }: { r: Row; onDone: () => void }) {
  const dir = useDirectory();
  const { me } = useAuth();
  const a = r.answers;
  const [dept, setDept] = useState(String(a.departmentId));
  const [level, setLevel] = useState(String(a.level ?? ""));
  const [position, setPosition] = useState<string>(a.position ?? "rep");
  const [rejecting, setRejecting] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const pending = r.status === "pending";
  const faculties = dir.faculties[me?.institution_id ?? 0] ?? [];

  async function decide(approve: boolean) {
    setBusy(true);
    setError("");
    try {
      const body: Record<string, unknown> = { approve, ...(note && { note }) };
      if (approve) {
        body.departmentId = Number(dept);
        if (r.requested_role === "course_rep") Object.assign(body, { level: Number(level), position });
      }
      await api(`/access-requests/${r.id}/review`, "POST", body);
      onDone();
    } catch (e: any) {
      setError(e instanceof ApiError ? e.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  }

  const detail = (label: string, value: string | undefined) =>
    value ? (
      <div>
        <dt className="text-xs text-muted">{label}</dt>
        <dd className="text-sm">{value}</dd>
      </div>
    ) : null;

  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-medium">{r.full_name}</h2>
          <p className="text-sm text-muted">{r.email}</p>
          <p className="text-xs text-muted">Signed up as {r.profile_department} · {levelLabel(r.profile_level)}</p>
        </div>
        <div className="flex items-center gap-2">
          <Chip tone="brown">{ROLE_LABEL[r.requested_role]}</Chip>
          <span className="text-xs text-muted">{timeAgo(r.created_at)}</span>
        </div>
      </div>

      <dl className="mt-4 grid gap-3 sm:grid-cols-2">
        {detail("Department they wrote", dir.nameOf(a.departmentId))}
        {r.requested_role === "course_rep" && detail("Level and position", `${levelLabel(a.level)} · ${a.position === "assistant" ? "Assistant" : "Class rep"}`)}
        {detail("Appointed or elected by", a.appointedBy)}
        {detail("Referee", a.referee)}
        {detail("Title", a.title)}
        {detail("Courses taught", a.courses)}
        {detail("Staff email", a.staffEmail)}
        {detail("Phone", r.phone)}
      </dl>

      <a href={r.whatsapp_link} target="_blank" rel="noreferrer" className="mt-4 inline-flex items-center gap-2 rounded-xl border border-border px-3.5 py-2 text-sm font-medium hover:bg-soft">
        Message on WhatsApp ↗
      </a>

      {pending ? (
        <div className="mt-5 border-t border-border pt-5">
          <p className="mb-3 text-sm font-medium">{r.requested_role === "course_rep" ? "Class scope you are approving" : "Department"}</p>
          <div className={cx("grid gap-3", r.requested_role === "course_rep" ? "sm:grid-cols-3" : "sm:grid-cols-1")}>
            <Select aria-label="Department" value={dept} onChange={(e) => setDept(e.target.value)}>
              {faculties.map((fac) => (
                <optgroup key={fac.id} label={fac.name}>
                  {fac.departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </optgroup>
              ))}
            </Select>
            {r.requested_role === "course_rep" && (
              <>
                <Select aria-label="Level" value={level} onChange={(e) => setLevel(e.target.value)}>
                  {LEVELS.map((n) => <option key={n} value={n}>{levelLabel(n)}</option>)}
                </Select>
                <Select aria-label="Position" value={position} onChange={(e) => setPosition(e.target.value)}>
                  <option value="rep">Class rep</option>
                  <option value="assistant">Assistant class rep</option>
                </Select>
              </>
            )}
          </div>
          {error && <div className="mt-3"><Alert>{error}</Alert></div>}
          {rejecting && (
            <div className="mt-3">
              <Field label="Reason (the person will see this)">
                <Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional" />
              </Field>
            </div>
          )}
          <div className="mt-4 flex flex-wrap gap-2">
            {!rejecting ? (
              <>
                <Button disabled={busy} onClick={() => decide(true)}>Approve</Button>
                <Button variant="danger" disabled={busy} onClick={() => setRejecting(true)}>Reject…</Button>
              </>
            ) : (
              <>
                <Button variant="danger" disabled={busy} onClick={() => decide(false)}>Confirm rejection</Button>
                <Button variant="ghost" disabled={busy} onClick={() => setRejecting(false)}>Back</Button>
              </>
            )}
          </div>
        </div>
      ) : (
        r.review_note && <p className="mt-4 text-sm text-muted">Your note: {r.review_note}</p>
      )}
    </Card>
  );
}

export default function AdminRequests() {
  const { me } = useAuth();
  const [tab, setTab] = useState<(typeof TABS)[number]>("pending");
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(() => {
    setRows(null);
    api<Row[]>(`/access-requests?status=${tab}`).then(setRows).catch((e) => setError(e.message));
  }, [tab]);
  useEffect(load, [load]);

  if (me?.role !== "super_admin") return <Alert>Only the super admin can review requests.</Alert>;

  return (
    <div>
      <h1 className="text-3xl font-medium">Access requests</h1>
      <p className="mt-2 text-sm text-muted">Check each person, confirm on WhatsApp, then approve or reject. Approving ends their current sessions so they log in fresh.</p>
      <div role="tablist" className="mt-6 inline-grid grid-cols-3 gap-1 rounded-xl bg-soft p-1">
        {TABS.map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}
            className={cx("rounded-lg px-4 py-2 text-sm font-medium capitalize transition", tab === t ? "bg-surface shadow-sm" : "text-muted hover:text-foreground")}>
            {t}
          </button>
        ))}
      </div>
      {error && <div className="mt-4"><Alert>{error}</Alert></div>}
      <div className="mt-6 space-y-4">
        {rows === null && !error && <Spinner />}
        {rows?.length === 0 && <p className="py-10 text-center text-sm text-muted">Nothing here.</p>}
        {rows?.map((r) => <RequestCard key={r.id} r={r} onDone={load} />)}
      </div>
    </div>
  );
}
