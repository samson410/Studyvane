import { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from "react";

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

export function Button({ variant = "primary", className, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "ghost" | "danger" }) {
  return (
    <button
      {...p}
      className={cx(
        "inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-medium transition disabled:opacity-50 disabled:cursor-not-allowed",
        variant === "primary" && "bg-primary text-on-primary hover:bg-primary-hover",
        variant === "ghost" && "border border-border bg-surface text-foreground hover:bg-soft",
        variant === "danger" && "border border-danger/40 text-danger hover:bg-danger/10",
        className,
      )}
    />
  );
}

const inputClass =
  "w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted/70 focus:border-primary";

export const Input = (p: InputHTMLAttributes<HTMLInputElement>) => <input {...p} className={cx(inputClass, p.className)} />;
export const Textarea = (p: TextareaHTMLAttributes<HTMLTextAreaElement>) => <textarea rows={3} {...p} className={cx(inputClass, p.className)} />;
export const Select = (p: SelectHTMLAttributes<HTMLSelectElement>) => <select {...p} className={cx(inputClass, "pr-8", p.className)} />;

export function Field({ label, hint, error, children }: { label: string; hint?: string; error?: string[] | string; children: ReactNode }) {
  const errors = Array.isArray(error) ? error : error ? [error] : [];
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-medium">{label}</span>
      {children}
      {hint && !errors.length && <span className="mt-1.5 block text-xs text-muted">{hint}</span>}
      {errors.map((e) => (
        <span key={e} className="mt-1.5 block text-xs text-danger">{e}</span>
      ))}
    </label>
  );
}

export const Card = ({ className, ...p }: React.HTMLAttributes<HTMLDivElement>) => (
  <div {...p} className={cx("rounded-2xl border border-border bg-surface p-5 sm:p-6", className)} />
);

const chipColor = {
  neutral: "bg-soft text-muted",
  brown: "bg-primary text-on-primary",
  good: "bg-success/15 text-success",
  bad: "bg-danger/15 text-danger",
};
export const Chip = ({ tone = "neutral", children }: { tone?: keyof typeof chipColor; children: ReactNode }) => (
  <span className={cx("inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium", chipColor[tone])}>{children}</span>
);

export const Alert = ({ tone = "bad", children }: { tone?: "bad" | "good"; children: ReactNode }) => (
  <div role="alert" className={cx("rounded-xl border px-4 py-3 text-sm", tone === "bad" ? "border-danger/30 bg-danger/10 text-danger" : "border-success/30 bg-success/10 text-success")}>
    {children}
  </div>
);

export const Spinner = () => (
  <div className="flex justify-center py-16" role="status" aria-label="Loading">
    <div className="h-6 w-6 animate-spin rounded-full border-2 border-border border-t-primary" />
  </div>
);

export const Logo = ({ size = 28 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
    <rect width="32" height="32" rx="8" className="fill-primary" />
    <path d="M9 21 16 8l7 13-7-3z" className="fill-on-primary" />
  </svg>
);
