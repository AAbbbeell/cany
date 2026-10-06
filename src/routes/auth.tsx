import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { needsSetup, setupSuperadmin } from "@/lib/users.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "Sign in — StoreKeeper POS" },
      { name: "description", content: "Sign in to your StoreKeeper POS account." },
      { property: "og:title", content: "Sign in — StoreKeeper POS" },
      { property: "og:description", content: "Sign in to your StoreKeeper POS account." },
    ],
  }),
  component: AuthPage,
});

function AuthPage() {
  const navigate = useNavigate();
  const check = useServerFn(needsSetup);
  const setup = useServerFn(setupSuperadmin);
  const { data } = useQuery({ queryKey: ["needs-setup"], queryFn: () => check() });
  const [busy, setBusy] = useState(false);
  const [f, setF] = useState({ email: "", password: "", full_name: "", store_name: "" });
  const isSetup = data?.needsSetup;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      if (isSetup) {
        await setup({ data: f });
        toast.success("Store created. Signing you in…");
      }
      const { error } = await supabase.auth.signInWithPassword({ email: f.email, password: f.password });
      if (error) throw error;
      navigate({ to: "/dashboard" });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  }

  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });

  return (
    <div className="grid min-h-screen place-items-center bg-surface px-4">
      <form onSubmit={submit} className="w-full max-w-sm space-y-4 rounded-2xl border bg-card p-8 shadow-soft">
        <div className="mb-2 flex items-center gap-2 font-display text-lg font-semibold">
          <img src="/cany-logo.png" alt="" aria-hidden="true" className="h-9 w-9 shrink-0 rounded-lg object-contain" />
          StoreKeeper
        </div>
        <h1 className="text-2xl font-semibold">{isSetup ? "Set up your store" : "Welcome back"}</h1>
        <p className="text-sm text-muted-foreground">
          {isSetup ? "Create the owner (Superadmin) account." : "Staff accounts are created by your Admin."}
        </p>
        {isSetup && (
          <>
            <div className="space-y-1.5"><Label>Store name</Label><Input required value={f.store_name} onChange={set("store_name")} /></div>
            <div className="space-y-1.5"><Label>Your full name</Label><Input required value={f.full_name} onChange={set("full_name")} /></div>
          </>
        )}
        <div className="space-y-1.5"><Label>Email</Label><Input type="email" required value={f.email} onChange={set("email")} /></div>
        <div className="space-y-1.5"><Label>Password</Label><Input type="password" required minLength={isSetup ? 8 : 1} value={f.password} onChange={set("password")} /></div>
        <Button className="w-full" disabled={busy}>{busy ? "Please wait…" : isSetup ? "Create store" : "Sign in"}</Button>
      </form>
    </div>
  );
}
