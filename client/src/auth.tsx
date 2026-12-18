import { createContext, ReactNode, useCallback, useContext, useEffect, useState } from "react";
import { api, refresh, setToken } from "./api";

export type Me = {
  id: number; email: string; full_name: string; department_id: number | null; level: number | null; role: string;
  institution_id: number; phone: string | null; is_owner: boolean;
  staff_department_id: number | null; staff_intake_year: number | null; staff_position: "rep" | "assistant" | null; staff_level: number | null;
  has_pending_request: boolean;
};

type Ctx = {
  me: Me | null;
  loading: boolean;
  bannerOn: boolean;
  hideBanner: () => void;
  login: (email: string, password: string) => Promise<void>;
  signup: (data: Record<string, unknown>) => Promise<void>;
  logout: () => Promise<void>;
  reload: () => Promise<void>;
};

const AuthContext = createContext<Ctx>(null as unknown as Ctx);
export const useAuth = () => useContext(AuthContext);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [loading, setLoading] = useState(true);
  const [bannerOn, setBannerOn] = useState(false);

  const reload = useCallback(async () => setMe(await api<Me>("/users/me")), []);

  useEffect(() => {
    (async () => {
      try {
        if (await refresh()) await reload();
      } catch {
        /* not logged in */
      } finally {
        setLoading(false);
      }
    })();
  }, [reload]);

  const start = async (res: { accessToken?: string; mfaRequired?: boolean }) => {
    if (res.mfaRequired || !res.accessToken) throw new Error("This account uses two-step login, which the app doesn't support yet.");
    setToken(res.accessToken);
    await reload();
    setBannerOn(true); // the access banner appears right after login
  };

  const value: Ctx = {
    me, loading, bannerOn,
    hideBanner: () => setBannerOn(false),
    login: async (email, password) => start(await api("/auth/login", "POST", { email, password })),
    signup: async (data) => start(await api("/auth/signup", "POST", data)),
    logout: async () => {
      await api("/auth/logout", "POST").catch(() => {});
      setToken(null);
      setMe(null);
      setBannerOn(false);
    },
    reload,
  };
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
