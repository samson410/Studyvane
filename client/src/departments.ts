import { useEffect, useState } from "react";
import { api } from "./api";

export type Faculty = { id: number; name: string; departments: { id: number; name: string }[] };
type Institution = { id: number; name: string };

// Fetched once and shared by every screen
let cache: Promise<{ institutions: Institution[]; faculties: Record<number, Faculty[]> }> | null = null;

function load() {
  cache ??= (async () => {
    const institutions = await api<Institution[]>("/institutions");
    const faculties: Record<number, Faculty[]> = {};
    for (const i of institutions) faculties[i.id] = await api<Faculty[]>(`/institutions/${i.id}/departments`);
    return { institutions, faculties };
  })().catch((e) => { cache = null; throw e; });
  return cache;
}

export function useDirectory() {
  const [data, setData] = useState<Awaited<ReturnType<typeof load>> | null>(null);
  useEffect(() => { load().then(setData).catch(() => {}); }, []);
  const all = data ? Object.values(data.faculties).flat() : [];
  const nameOf = (id: number | null | undefined) =>
    id ? all.flatMap((f) => f.departments).find((d) => d.id === id)?.name ?? "" : "";
  return { ready: !!data, institutions: data?.institutions ?? [], faculties: data?.faculties ?? {}, nameOf };
}
