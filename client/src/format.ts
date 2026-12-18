export const LEVELS = [100, 200, 300, 400, 500, 600];
export const levelLabel = (n: number | null | undefined) => (n ? `${n} Level` : "");

export const ROLE_LABEL: Record<string, string> = {
  student: "Student", course_rep: "Class rep", lecturer: "Lecturer", department_admin: "Department admin", super_admin: "Super admin",
};
export const POSITION_LABEL = { rep: "Class rep", assistant: "Assistant class rep" } as const;

export function roleText(me: { role: string; staff_position: "rep" | "assistant" | null }) {
  return me.role === "course_rep" && me.staff_position ? POSITION_LABEL[me.staff_position] : ROLE_LABEL[me.role] ?? me.role;
}

export function timeAgo(iso: string) {
  const s = Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return `${Math.floor(s / 86400)} d ago`;
}

export const greeting = () => {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
};
