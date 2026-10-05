import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export type Role = "superadmin" | "admin" | "salesperson";

export type Me = {
  id: string;
  email: string;
  full_name: string;
  is_active: boolean;
  role: Role | null;
  isManager: boolean;
  isSuper: boolean;
};

export const meQuery = {
  queryKey: ["me"],
  queryFn: async (): Promise<Me | null> => {
    const { data: u } = await supabase.auth.getUser();
    if (!u.user) return null;
    const [{ data: profile }, { data: roles }] = await Promise.all([
      supabase.from("profiles").select("*").eq("id", u.user.id).maybeSingle(),
      supabase.from("user_roles").select("role").eq("user_id", u.user.id),
    ]);
    const list = (roles ?? []).map((r) => r.role as Role);
    const role: Role | null = list.includes("superadmin")
      ? "superadmin"
      : list.includes("admin")
        ? "admin"
        : list.includes("salesperson")
          ? "salesperson"
          : null;
    return {
      id: u.user.id,
      email: u.user.email ?? "",
      full_name: profile?.full_name ?? "",
      is_active: profile?.is_active ?? false,
      role,
      isManager: role === "superadmin" || role === "admin",
      isSuper: role === "superadmin",
    };
  },
};

export const useMe = () => useQuery(meQuery);
