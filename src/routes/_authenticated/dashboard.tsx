import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useMe } from "@/lib/me";
import { naira, dateTime } from "@/lib/format";
import { PageHeader, Stat } from "@/components/AppShell";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/_authenticated/dashboard")({
  head: () => ({ meta: [{ title: "Dashboard — StoreKeeper POS" }] }),
  component: Dashboard,
});

function Dashboard() {
  const { data: me } = useMe();
  const since = new Date();
  since.setDate(since.getDate() - 6);
  since.setHours(0, 0, 0, 0);

  const { data: sales = [] } = useQuery({
    queryKey: ["dash-sales"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("sales")
        .select("id, receipt_no, total, created_at, payment_method, customers(name)")
        .gte("created_at", since.toISOString())
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });

  const { data: products = [] } = useQuery({
    queryKey: ["dash-products"],
    enabled: !!me?.isManager,
    queryFn: async () => {
      const { data, error } = await supabase.from("products").select("id, name, stock_qty, reorder_level, is_active");
      if (error) throw error;
      return data;
    },
  });

  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  const today = sales.filter((s) => new Date(s.created_at) >= todayStart);
  const todayRev = today.reduce((a, s) => a + Number(s.total), 0);
  const weekRev = sales.reduce((a, s) => a + Number(s.total), 0);
  const low = products.filter((p) => p.is_active && p.stock_qty <= p.reorder_level);

  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(since);
    d.setDate(d.getDate() + i);
    const key = d.toDateString();
    const total = sales.filter((s) => new Date(s.created_at).toDateString() === key).reduce((a, s) => a + Number(s.total), 0);
    return { label: d.toLocaleDateString("en-NG", { weekday: "short" }), total };
  });
  const max = Math.max(1, ...days.map((d) => d.total));

  return (
    <div>
      <PageHeader
        title={`Hello, ${me?.full_name?.split(" ")[0] || "there"}`}
        sub={me?.isManager ? "Here's how the store is doing." : "Here's how your sales are going."}
        action={<Button asChild><Link to="/pos">Start selling</Link></Button>}
      />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Today's revenue" value={naira(todayRev)} />
        <Stat label="Sales today" value={today.length} />
        <Stat label="Last 7 days" value={naira(weekRev)} hint={`${sales.length} sales`} />
        {me?.isManager ? (
          <Stat label="Low stock items" value={low.length} hint="At or below reorder level" />
        ) : (
          <Stat label="Avg. sale today" value={naira(today.length ? todayRev / today.length : 0)} />
        )}
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <div className="rounded-xl border bg-card p-6 shadow-soft lg:col-span-2">
          <h2 className="font-semibold">Revenue, last 7 days</h2>
          <div className="mt-6 flex h-48 items-end gap-3">
            {days.map((d) => (
              <div key={d.label} className="flex flex-1 flex-col items-center gap-2">
                <div className="flex w-full flex-1 items-end">
                  <div className="w-full rounded-t-md bg-primary/85" style={{ height: `${(d.total / max) * 100}%`, minHeight: 2 }} title={naira(d.total)} />
                </div>
                <span className="text-xs text-muted-foreground">{d.label}</span>
              </div>
            ))}
          </div>
        </div>
        <div className="rounded-xl border bg-card p-6 shadow-soft">
          <h2 className="font-semibold">{me?.isManager ? "Low stock" : "Recent sales"}</h2>
          <ul className="mt-4 space-y-3 text-sm">
            {me?.isManager
              ? low.slice(0, 8).map((p) => (
                  <li key={p.id} className="flex justify-between">
                    <span className="truncate">{p.name}</span>
                    <span className="rounded bg-warning px-2 text-xs font-semibold text-warning-foreground">{p.stock_qty} left</span>
                  </li>
                ))
              : sales.slice(0, 8).map((s) => (
                  <li key={s.id} className="flex justify-between">
                    <span>{s.receipt_no}</span>
                    <span className="tabular font-medium">{naira(s.total)}</span>
                  </li>
                ))}
            {me?.isManager && low.length === 0 && <li className="text-muted-foreground">All stock levels look good.</li>}
            {!me?.isManager && sales.length === 0 && <li className="text-muted-foreground">No sales yet this week.</li>}
          </ul>
        </div>
      </div>

      {me?.isManager && (
        <div className="mt-6 rounded-xl border bg-card p-6 shadow-soft">
          <h2 className="font-semibold">Recent sales</h2>
          <div className="mt-4 divide-y text-sm">
            {sales.slice(0, 8).map((s) => (
              <Link key={s.id} to="/sales/$id" params={{ id: s.id }} className="flex items-center justify-between py-3 hover:text-primary">
                <span className="font-medium">{s.receipt_no}</span>
                <span className="text-muted-foreground">{s.customers?.name ?? "Walk-in"}</span>
                <span className="hidden text-muted-foreground sm:inline">{dateTime(s.created_at)}</span>
                <span className="tabular font-semibold">{naira(s.total)}</span>
              </Link>
            ))}
            {sales.length === 0 && <p className="py-3 text-muted-foreground">No sales yet.</p>}
          </div>
        </div>
      )}
    </div>
  );
}
