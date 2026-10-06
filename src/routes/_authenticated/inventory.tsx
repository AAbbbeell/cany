import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useMe } from "@/lib/me";
import { naira, dateTime } from "@/lib/format";
import { NoAccess, PageHeader, Stat } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export const Route = createFileRoute("/_authenticated/inventory")({
  head: () => ({ meta: [{ title: "Inventory — StoreKeeper POS" }] }),
  component: Inventory,
});

const reasons = [
  { v: "restock", l: "Restock (add)" },
  { v: "damaged", l: "Damaged (remove)" },
  { v: "lost", l: "Lost / missing (remove)" },
  { v: "returned", l: "Customer return (add)" },
  { v: "correction", l: "Count correction" },
];

function Inventory() {
  const { data: me } = useMe();
  const qc = useQueryClient();
  const [adj, setAdj] = useState<{ id: string; name: string } | null>(null);
  const [f, setF] = useState({ qty: "", reason: "restock", note: "" });
  const [onlyLow, setOnlyLow] = useState(false);

  const { data: products = [] } = useQuery({
    queryKey: ["all-products"],
    queryFn: async () => (await supabase.from("products").select("*, categories(name)").order("name")).data ?? [],
  });
  const { data: moves = [] } = useQuery({
    queryKey: ["movements"],
    queryFn: async () => (await supabase.from("stock_movements").select("*, products(name)").order("created_at", { ascending: false }).limit(30)).data ?? [],
  });

  if (!me?.isManager) return <NoAccess />;

  const low = products.filter((p) => p.stock_qty <= p.reorder_level);
  const value = products.reduce((a, p) => a + Number(p.cost_price) * p.stock_qty, 0);
  const shown = onlyLow ? low : products;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!adj) return;
    let n = Math.abs(Number(f.qty));
    if (!n) { toast.error("Enter a quantity"); return; }
    if (f.reason === "damaged" || f.reason === "lost") n = -n;
    if (f.reason === "correction") n = Number(f.qty);
    const { error } = await supabase.rpc("adjust_stock", { _product_id: adj.id, _change: n, _reason: f.reason, _note: f.note.trim().slice(0, 300) });
    if (error) { toast.error(error.message); return; }
    toast.success("Stock updated");
    setAdj(null);
    setF({ qty: "", reason: "restock", note: "" });
    qc.invalidateQueries();
  }

  return (
    <div>
      <PageHeader title="Inventory" sub="Stock levels and adjustments." />
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <Stat label="Products" value={products.length} />
        <Stat label="Low or out of stock" value={low.length} />
        <Stat label="Stock value (cost)" value={naira(value)} />
      </div>
      <div className="mb-3 flex gap-2">
        <Button variant={onlyLow ? "outline" : "secondary"} size="sm" onClick={() => setOnlyLow(false)}>All</Button>
        <Button variant={onlyLow ? "secondary" : "outline"} size="sm" onClick={() => setOnlyLow(true)}>Low stock only</Button>
      </div>
      <div className="grid gap-6 xl:grid-cols-[1fr_360px]">
        <div className="overflow-x-auto rounded-xl border bg-card shadow-soft">
          <table className="w-full text-sm">
            <thead className="bg-surface text-left text-xs uppercase text-muted-foreground">
              <tr><th className="p-3">Product</th><th className="p-3">Category</th><th className="p-3 text-right">In stock</th><th className="p-3 text-right">Reorder at</th><th className="p-3" /></tr>
            </thead>
            <tbody className="divide-y">
              {shown.map((p) => (
                <tr key={p.id}>
                  <td className="p-3 font-medium">{p.name}</td>
                  <td className="p-3">{p.categories?.name ?? "—"}</td>
                  <td className="tabular p-3 text-right">
                    <span className={p.stock_qty === 0 ? "font-semibold text-destructive" : p.stock_qty <= p.reorder_level ? "rounded bg-warning px-2 font-semibold text-warning-foreground" : ""}>{p.stock_qty}</span>
                  </td>
                  <td className="tabular p-3 text-right text-muted-foreground">{p.reorder_level}</td>
                  <td className="p-3 text-right"><Button size="sm" variant="outline" onClick={() => setAdj({ id: p.id, name: p.name })}>Adjust</Button></td>
                </tr>
              ))}
              {shown.length === 0 && <tr><td colSpan={5} className="p-8 text-center text-muted-foreground">Nothing to show.</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="h-fit rounded-xl border bg-card p-5 shadow-soft">
          <h2 className="font-semibold">Recent stock changes</h2>
          <ul className="mt-3 divide-y text-sm">
            {moves.map((m) => (
              <li key={m.id} className="flex justify-between gap-2 py-2">
                <div className="min-w-0">
                  <div className="truncate font-medium">{m.products?.name}</div>
                  <div className="text-xs capitalize text-muted-foreground">{m.reason} · {dateTime(m.created_at)}</div>
                </div>
                <span className={`tabular font-semibold ${m.change > 0 ? "text-success" : "text-destructive"}`}>{m.change > 0 ? "+" : ""}{m.change}</span>
              </li>
            ))}
            {moves.length === 0 && <li className="py-2 text-muted-foreground">No changes yet.</li>}
          </ul>
        </div>
      </div>

      <Dialog open={!!adj} onOpenChange={(o) => !o && setAdj(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Adjust stock · {adj?.name}</DialogTitle></DialogHeader>
          <form onSubmit={save} className="space-y-3">
            <div className="space-y-1.5">
              <Label>Reason</Label>
              <Select value={f.reason} onValueChange={(v) => setF({ ...f, reason: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{reasons.map((r) => <SelectItem key={r.v} value={r.v}>{r.l}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>{f.reason === "correction" ? "Change (use minus to remove, e.g. -3)" : "Quantity"}</Label>
              <Input type="number" required value={f.qty} onChange={(e) => setF({ ...f, qty: e.target.value })} />
            </div>
            <div className="space-y-1.5"><Label>Note</Label><Input maxLength={300} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></div>
            <Button className="w-full">Save</Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
