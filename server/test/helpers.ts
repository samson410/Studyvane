import { db } from "../src/db";

export type Res = { status: number; body: any; cookie?: string };

export function client(base: string) {
  return async function call(path: string, method = "GET", body?: object, token?: string, cookie?: string): Promise<Res> {
    const res = await fetch(base + path, {
      method,
      headers: { "content-type": "application/json", ...(token && { authorization: `Bearer ${token}` }), ...(cookie && { cookie }) },
      body: body && JSON.stringify(body),
    });
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : null, cookie: res.headers.get("set-cookie")?.split(";")[0] };
  };
}

export const PW = "Kestrel4Lantern";

/** Tests use @example.com addresses only; clear leftovers from earlier runs (use a throwaway database!). */
export const cleanup = () => db.query("DELETE FROM users WHERE email LIKE '%@example.com'");

export async function lookup(call: ReturnType<typeof client>) {
  const institutionId = (await call("/institutions")).body.find((i: any) => i.name.includes("AAUA")).id;
  const faculties = (await call(`/institutions/${institutionId}/departments`)).body;
  const dept = (name: string) => faculties.flatMap((f: any) => f.departments).find((d: any) => d.name === name).id as number;
  return { institutionId, faculties, dept };
}
