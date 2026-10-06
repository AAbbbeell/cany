import { Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { LayoutDashboard, ShoppingCart, Package, Boxes, Receipt, Users, UserCog, Settings, LogOut } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useMe } from "@/lib/me";
import { roleLabel } from "@/lib/format";
import { Button } from "@/components/ui/button";

const nav = [
  { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard, who: "all" },
  { to: "/pos", label: "Sell", icon: ShoppingCart, who: "all" },
  { to: "/sales", label: "Sales & receipts", icon: Receipt, who: "all" },
  { to: "/customers", label: "Customers", icon: Users, who: "all" },
  { to: "/products", label: "Products", icon: Package, who: "manager" },
  { to: "/inventory", label: "Inventory", icon: Boxes, who: "manager" },
  { to: "/staff", label: "Staff", icon: UserCog, who: "manager" },
  { to: "/settings", label: "Store settings", icon: Settings, who: "super" },
] as const;

export function AppShell({ children }: { children: ReactNode }) {
  const { data: me, isLoading } = useMe();
  const qc = useQueryClient();
  const navigate = useNavigate();

  async function signOut() {
    await qc.cancelQueries();
    qc.clear();
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  }

  if (isLoading) return <div className="grid min-h-screen place-items-center text-muted-foreground">Loading…</div>;

  if (!me || !me.role || !me.is_active) {
    return (
      <div className="grid min-h-screen place-items-center px-4">
        <div className="max-w-sm text-center">
          <h1 className="text-xl font-semibold">Account not active</h1>
          <p className="mt-2 text-sm text-muted-foreground">Your account has been deactivated or has no role. Contact your Admin.</p>
          <Button className="mt-6" variant="outline" onClick={signOut}>Sign out</Button>
        </div>
      </div>
    );
  }

  const items = nav.filter((n) => n.who === "all" || (n.who === "manager" && me.isManager) || (n.who === "super" && me.isSuper));

  return (
    <div className="min-h-screen bg-background md:flex">
      <aside className="no-print border-b bg-sidebar md:sticky md:top-0 md:flex md:h-screen md:w-60 md:flex-col md:border-b-0 md:border-r">
        <div className="flex items-center gap-2 px-5 py-5 font-display font-semibold">
          <img src="/cany-logo.png" alt="" aria-hidden="true" className="h-8 w-8 shrink-0 rounded-lg object-contain" />
          StoreKeeper
        </div>
        <nav className="flex gap-1 overflow-x-auto px-3 pb-3 md:flex-1 md:flex-col md:pb-0">
          {items.map((n) => (
            <Link
              key={n.to}
              to={n.to}
              className="flex shrink-0 items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-sidebar-foreground transition-colors hover:bg-sidebar-accent"
              activeProps={{ className: "bg-sidebar-accent text-sidebar-accent-foreground" }}
            >
              <n.icon className="h-4 w-4" />
              {n.label}
            </Link>
          ))}
        </nav>
        <div className="hidden border-t p-4 md:block">
          <div className="truncate text-sm font-semibold">{me.full_name || me.email}</div>
          <div className="text-xs text-muted-foreground">{roleLabel[me.role]}</div>
          <Button variant="ghost" size="sm" className="mt-2 w-full justify-start px-2" onClick={signOut}>
            <LogOut className="h-4 w-4" /> Sign out
          </Button>
        </div>
        <div className="flex items-center justify-between border-t px-4 py-2 md:hidden">
          <span className="text-xs text-muted-foreground">{me.full_name} · {roleLabel[me.role]}</span>
          <Button variant="ghost" size="sm" onClick={signOut}><LogOut className="h-4 w-4" /></Button>
        </div>
      </aside>
      <main className="min-w-0 flex-1 p-4 md:p-8">{children}</main>
    </div>
  );
}

export function PageHeader({ title, sub, action }: { title: string; sub?: string; action?: ReactNode }) {
  return (
    <div className="no-print mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-semibold md:text-3xl">{title}</h1>
        {sub && <p className="mt-1 text-sm text-muted-foreground">{sub}</p>}
      </div>
      {action}
    </div>
  );
}

export function NoAccess() {
  return <div className="rounded-xl border bg-card p-10 text-center text-muted-foreground">You don't have access to this page.</div>;
}

export function Stat({ label, value, hint }: { label: string; value: ReactNode; hint?: string }) {
  return (
    <div className="rounded-xl border bg-card p-5 shadow-soft">
      <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</div>
      <div className="tabular mt-2 font-display text-2xl font-semibold">{value}</div>
      {hint && <div className="mt-1 text-xs text-muted-foreground">{hint}</div>}
    </div>
  );
}
