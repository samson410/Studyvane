// Nigerian academic sessions start around September. A 300-level student in session 2026/27 started in 2024.
export const sessionStartYear = (now = new Date()) => (now.getMonth() >= 8 ? now.getFullYear() : now.getFullYear() - 1);

export const intakeYearFor = (level: number) => sessionStartYear() - (level / 100 - 1);

/** Current level for an intake year, or null once they are past 600 level (graduated). */
export function levelFor(intakeYear: number): number | null {
  const level = (sessionStartYear() - intakeYear + 1) * 100;
  return level >= 100 && level <= 600 ? level : null;
}
