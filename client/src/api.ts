export class ApiError extends Error {
  constructor(public status: number, public data: any) {
    super(data?.error ?? "Something went wrong. Please try again.");
  }
  /** Field messages from the server, e.g. { password: ["Include a number"] } */
  get fields(): Record<string, string[]> {
    return this.data?.details ?? {};
  }
}

// The short-lived access token lives only in memory; the long-lived one is an httpOnly cookie the browser handles.
let token: string | null = null;
let refreshing: Promise<boolean> | null = null;
export const setToken = (t: string | null) => { token = t; };

function send(path: string, method: string, body?: unknown) {
  return fetch("/api" + path, {
    method,
    credentials: "include",
    headers: { ...(body !== undefined && { "content-type": "application/json" }), ...(token && { authorization: `Bearer ${token}` }) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

export function refresh(): Promise<boolean> {
  refreshing ??= (async () => {
    try {
      const res = await send("/auth/refresh", "POST");
      if (!res.ok) return false;
      token = (await res.json()).accessToken;
      return true;
    } catch {
      return false;
    } finally {
      setTimeout(() => { refreshing = null; }, 0);
    }
  })();
  return refreshing;
}

export async function api<T = any>(path: string, method = "GET", body?: unknown): Promise<T> {
  let res = await send(path, method, body);
  if (res.status === 401 && !path.startsWith("/auth/") && (await refresh())) res = await send(path, method, body);
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) throw new ApiError(res.status, data);
  return data as T;
}
