import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

async function superadminCount() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { count, error } = await supabaseAdmin
    .from("user_roles")
    .select("id", { count: "exact", head: true })
    .eq("role", "superadmin");
  if (error) throw new Error(error.message);
  return count ?? 0;
}

export const needsSetup = createServerFn({ method: "GET" }).handler(async () => {
  return { needsSetup: (await superadminCount()) === 0 };
});

const newUser = z.object({
  email: z.string().trim().email().max(255),
  password: z.string().min(8).max(72),
  full_name: z.string().trim().min(1).max(100),
  phone: z.string().trim().max(30).optional(),
});

async function provisionUser(input: z.infer<typeof newUser>, role: "superadmin" | "admin" | "salesperson") {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin.auth.admin.createUser({
    email: input.email,
    password: input.password,
    email_confirm: true,
    user_metadata: { full_name: input.full_name },
  });
  if (error || !data.user) throw new Error(error?.message ?? "Could not create user");
  const id = data.user.id;
  const { error: pe } = await supabaseAdmin
    .from("profiles")
    .insert({ id, full_name: input.full_name, email: input.email, phone: input.phone || null });
  if (pe) throw new Error(pe.message);
  const { error: re } = await supabaseAdmin.from("user_roles").insert({ user_id: id, role });
  if (re) throw new Error(re.message);
  return id;
}

export const setupSuperadmin = createServerFn({ method: "POST" })
  .inputValidator((d) => newUser.extend({ store_name: z.string().trim().min(1).max(100) }).parse(d))
  .handler(async ({ data }) => {
    if ((await superadminCount()) > 0) throw new Error("Setup has already been completed");
    await provisionUser(data, "superadmin");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await supabaseAdmin.from("store_settings").update({ store_name: data.store_name }).eq("id", 1);
    return { ok: true };
  });

async function callerRoles(supabase: any, userId: string) {
  const [{ data: roles }, { data: profile }] = await Promise.all([
    supabase.from("user_roles").select("role").eq("user_id", userId),
    supabase.from("profiles").select("is_active").eq("id", userId).maybeSingle(),
  ]);
  const list: string[] = (roles ?? []).map((r: { role: string }) => r.role);
  const active = !!profile?.is_active;
  return { isSuper: active && list.includes("superadmin"), isAdmin: active && list.includes("admin") };
}

async function targetRole(userId: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data } = await supabaseAdmin.from("user_roles").select("role").eq("user_id", userId);
  const list = (data ?? []).map((r) => r.role);
  return list.includes("superadmin") ? "superadmin" : list.includes("admin") ? "admin" : "salesperson";
}

function canManage(caller: { isSuper: boolean; isAdmin: boolean }, target: string) {
  if (target === "superadmin") return false;
  if (target === "admin") return caller.isSuper;
  return caller.isSuper || caller.isAdmin;
}

export const createStaff = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => newUser.extend({ role: z.enum(["admin", "salesperson"]) }).parse(d))
  .handler(async ({ data, context }) => {
    const caller = await callerRoles(context.supabase, context.userId);
    if (!canManage(caller, data.role)) throw new Error("You are not allowed to create this account");
    await provisionUser(data, data.role);
    return { ok: true };
  });

export const updateStaff = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        user_id: z.string().uuid(),
        full_name: z.string().trim().min(1).max(100).optional(),
        phone: z.string().trim().max(30).optional(),
        is_active: z.boolean().optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    if (data.user_id === context.userId) throw new Error("You cannot change your own account here");
    const caller = await callerRoles(context.supabase, context.userId);
    if (!canManage(caller, await targetRole(data.user_id))) throw new Error("Not allowed");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const patch: { full_name?: string; phone?: string | null; is_active?: boolean } = {};
    if (data.full_name !== undefined) patch.full_name = data.full_name;
    if (data.phone !== undefined) patch.phone = data.phone || null;
    if (data.is_active !== undefined) patch.is_active = data.is_active;
    const { error } = await supabaseAdmin.from("profiles").update(patch).eq("id", data.user_id);
    if (error) throw new Error(error.message);
    if (data.is_active !== undefined) {
      await supabaseAdmin.auth.admin.updateUserById(data.user_id, {
        ban_duration: data.is_active ? "none" : "876000h",
      });
    }
    return { ok: true };
  });

export const deleteStaff = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ user_id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const caller = await callerRoles(context.supabase, context.userId);
    if (!caller.isSuper || data.user_id === context.userId) throw new Error("Not allowed");
    if ((await targetRole(data.user_id)) === "superadmin") throw new Error("Not allowed");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await supabaseAdmin.from("user_roles").delete().eq("user_id", data.user_id);
    await supabaseAdmin.from("profiles").delete().eq("id", data.user_id);
    const { error } = await supabaseAdmin.auth.admin.deleteUser(data.user_id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });
