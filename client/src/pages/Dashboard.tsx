import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";
import { useAuth } from "../auth";
import { useDirectory } from "../departments";
import { greeting, levelLabel, POSITION_LABEL, roleText, timeAgo } from "../format";
import { Card, Chip } from "../ui";

const BANNER_SECONDS = 20;

function AccessBanner() {
  const { hideBanner } = useAuth();
  useEffect(() => {
    const t = setTimeout(hideBanner, BANNER_SECONDS * 1000);
    return () => clearTimeout(t);
  }, [hideBanner]);
  return (
    <div role="status" className="relative mb-6 overflow-hidden rounded-2xl bg-primary text-on-primary">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3 px-5 py-4">
        <div className="min-w-0 flex-1">
          <p className="font-medium">Are you a lecturer or a class rep?</p>
          <p className="text-sm opacity-80">Request staff access to manage courses and notes for your class.</p>
        </div>
        <Link to="/request-access" onClick={hideBanner} className="rounded-xl bg-on-primary px-4 py-2 text-sm font-medium text-primary hover:opacity-90">
          Request access
        </Link>
        <button onClick={hideBanner} aria-label="Dismiss" className="grid h-8 w-8 place-items-center rounded-lg text-on-primary/80 hover:bg-on-primary/10">
          ✕
        </button>
      </div>
      <div className="h-1 origin-left bg-on-primary/40" style={{ animation: `shrink ${BANNER_SECONDS}s linear forwards` }} />
    </div>
  );
}

const COMING = [
  { title: "My courses", text: "Course pages for your department and level." },
  { title: "Notes hub", text: "Notes shared by coursemates, reps and lecturers." },
  { title: "Semester planner", text: "Your timetable, deadlines and exam dates." },
];

export default function Dashboard() {
  const { me, bannerOn } = useAuth();
  const dir = useDirectory();
  const [pendingCount, setPendingCount] = useState<number | null>(null);
  const [lastRejected, setLastRejected] = useState<{ note: string | null; at: string } | null>(null);

  useEffect(() => {
    if (me?.role === "super_admin") api("/access-requests").then((r) => setPendingCount(r.length)).catch(() => {});
    if (me?.role === "student") {
      api("/access-requests/mine").then((rows: any[]) => {
        const latest = rows[0];
        setLastRejected(latest?.status === "rejected" ? { note: latest.review_note, at: latest.reviewed_at } : null);
      }).catch(() => {});
    }
  }, [me?.role, me?.has_pending_request]);

  if (!me) return null;
  const first = me.full_name.split(" ")[0];
  const isStudent = me.role === "student";
  const scope =
    me.role === "course_rep"
      ? `${POSITION_LABEL[me.staff_position ?? "rep"]} for ${dir.nameOf(me.staff_department_id)}${me.staff_level ? ` · ${levelLabel(me.staff_level)}` : ""}`
      : me.role === "lecturer" ? dir.nameOf(me.staff_department_id) : "";

  return (
    <div>
      {isStudent && bannerOn && !me.has_pending_request && <AccessBanner />}

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm text-muted">{greeting()}</p>
          <h1 className="text-3xl font-medium sm:text-4xl">{first}</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Chip tone="brown">{roleText(me)}</Chip>
          {me.role === "student" && me.level && <Chip>{levelLabel(me.level)}</Chip>}
        </div>
      </div>
      <p className="mt-1 text-sm text-muted">{scope || dir.nameOf(me.department_id)}</p>

      <div className="mt-8 space-y-4">
        {me.role === "super_admin" && (
          <Link to="/admin/requests" className="block">
            <Card className="flex items-center justify-between gap-4 transition hover:bg-soft">
              <div>
                <h2 className="text-lg font-medium">Access requests</h2>
                <p className="text-sm text-muted">Review lecturers and class reps waiting for approval.</p>
              </div>
              <Chip tone={pendingCount ? "brown" : "neutral"}>{pendingCount === null ? "…" : `${pendingCount} waiting`}</Chip>
            </Card>
          </Link>
        )}

        {isStudent && me.has_pending_request && (
          <Card className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-medium">Your staff access request is under review</h2>
              <p className="text-sm text-muted">We may contact you on WhatsApp to confirm. You can keep using Studyvane meanwhile.</p>
            </div>
            <Chip>Pending</Chip>
          </Card>
        )}

        {isStudent && !me.has_pending_request && lastRejected && (
          <Card>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-medium">Your last request wasn't approved</h2>
                <p className="text-sm text-muted">
                  {lastRejected.note ? `Reason: ${lastRejected.note}. ` : ""}Decided {timeAgo(lastRejected.at)}. You can apply again at any time.
                </p>
              </div>
              <Link to="/request-access" className="text-sm font-medium underline underline-offset-4">Apply again</Link>
            </div>
          </Card>
        )}

        <div className="grid gap-4 sm:grid-cols-3">
          {COMING.map((c) => (
            <Card key={c.title}>
              <Chip>Coming soon</Chip>
              <h2 className="mt-3 text-lg font-medium">{c.title}</h2>
              <p className="mt-1 text-sm text-muted">{c.text}</p>
            </Card>
          ))}
        </div>
      </div>
    </div>
  );
}
