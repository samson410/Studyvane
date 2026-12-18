import { ReactNode } from "react";
import { Logo } from "../ui";

export default function AuthLayout({ title, subtitle, children, footer }: { title: string; subtitle: string; children: ReactNode; footer: ReactNode }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-[1fr_1.1fr]">
      <aside className="hidden flex-col justify-between bg-primary p-12 text-on-primary lg:flex">
        <div className="flex items-center gap-3">
          <svg width="34" height="34" viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="8" fill="currentColor" opacity=".18" /><path d="M9 21 16 8l7 13-7-3z" fill="currentColor" /></svg>
          <span className="font-serif text-2xl font-semibold">Studyvane</span>
        </div>
        <div>
          <h2 className="font-serif text-4xl font-medium leading-tight">Everything for your course, in one place.</h2>
          <p className="mt-4 max-w-md text-base opacity-80">
            Course pages, notes from your coursemates and lecturers, and a semester plan that keeps you on track, from 100 level to final year.
          </p>
        </div>
        <p className="text-sm opacity-60">Adekunle Ajasin University, Akungba-Akoko</p>
      </aside>
      <main className="flex items-center justify-center px-4 py-10">
        <div className="w-full max-w-md">
          <div className="mb-8 flex items-center gap-2.5 lg:hidden">
            <Logo />
            <span className="font-serif text-xl font-semibold">Studyvane</span>
          </div>
          <h1 className="text-3xl font-medium">{title}</h1>
          <p className="mt-2 text-sm text-muted">{subtitle}</p>
          <div className="mt-8">{children}</div>
          <p className="mt-6 text-center text-sm text-muted">{footer}</p>
        </div>
      </main>
    </div>
  );
}
