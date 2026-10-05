import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { naira, dateTime } from "@/lib/format";
import { PageHeader, Stat } from "@/components/AppShell";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

export const Route = createFileRoute("/_authenticated/sales/")({
  head: () => ({ meta: [{ title: "Sales — StoreKeeper POS" }] }),
  component: Sales,
});

function Sales() {
  const [range, setRange] = useState("today");
  const [q, setQ] = useState("");
  const { data: sales = [] } = useQuery({
    queryKey: ["sales", range],
    queryFn: async () => {
      let query = supabase
        .from("sales")
        .select("id, receipt_no, total, discount, payment_method, created_at, salesperson_id, customers(name)")
        .order("created_at", { ascending: false })
        .limit(500);
      if (range !== "all") {
        const d = new Date();
        d.setHours(0, 0, 0, 0);
        if (range === "week") d.setDate(d.getDate() - 6);
        if (range === "month") d.setDate(d.getDate() - 29);
        query = query.gte("created_at", d.toISOString());
      }
      const { data, error } = await query;
      if (error) throw error;
      return data;
    },
  });
  const { data: people = [] } = useQuery({
    queryKey: ["people-names"],
    queryFn: async () => (await supabase.from("profiles").select("id, full_name")).data ?? [],
  });
  const name = (id: string) => people.find((p) => p.id === id)?.full_name ?? "—";
  const shown = sales.filter((s) => s.receipt_no.toLowerCase().includes(q.toLowerCase()) || (s.customers?.name ?? "").toLowerCase().includes(q.toLowerCase()));
  const revenue = shown.reduce((a, s) => a + Number(s.total), 0);

  return (
    <div>
      <PageHeader title="Sales & receipts" sub="Tap a sale to see or print its receipt." />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Tabs value={range} onValueChange={setRange}>
          <TabsList>
            <TabsTrigger value="today">Today</TabsTrigger>
            <TabsTrigger value="week">7 days</TabsTrigger>
            <TabsTrigger value="month">30 days</TabsTrigger>
            <TabsTrigger value="all">All</TabsTrigger>
          </TabsList>
        </Tabs>
        <Input className="max-w-xs" placeholder="Search receipt or customer…" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <div className="mb-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Stat label="Revenue" value={naira(revenue)} />
        <Stat label="Sales" value={shown.length} />
        <Stat label="Average sale" value={naira(shown.length ? revenue / shown.length : 0)} />
      </div>
      <div className="overflow-x-auto rounded-xl border bg-card shadow-soft">
        <table className="w-full text-sm">
          <thead className="bg-surface text-left text-xs uppercase text-muted-foreground">
            <tr><th className="p-3">Receipt</th><th className="p-3">Date</th><th className="p-3">Customer</th><th className="p-3">Sold by</th><th className="p-3">Payment</th><th className="p-3 text-right">Total</th></tr>
          </thead>
          <tbody className="divide-y">
            {shown.map((s) => (
              <tr key={s.id} className="hover:bg-surface">
                <td className="p-3 font-medium"><Link to="/sales/$id" params={{ id: s.id }} className="text-primary hover:underline">{s.receipt_no}</Link></td>
                <td className="p-3 text-muted-foreground">{dateTime(s.created_at)}</td>
                <td className="p-3">{s.customers?.name ?? "Walk-in"}</td>
                <td className="p-3">{name(s.salesperson_id)}</td>
                <td className="p-3 capitalize">{s.payment_method}</td>
                <td className="tabular p-3 text-right font-semibold">{naira(s.total)}</td>
              </tr>
            ))}
            {shown.length === 0 && <tr><td colSpan={6} className="p-8 text-center text-muted-foreground">No sales in this period.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
