import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Pencil, Plus } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useMe } from "@/lib/me";
import { naira } from "@/lib/format";
import { NoAccess, PageHeader } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export const Route = createFileRoute("/_authenticated/products")({
  head: () => ({ meta: [{ title: "Products — StoreKeeper POS" }] }),
  component: Products,
});

type Form = { id?: string; name: string; sku: string; category_id: string; cost_price: string; selling_price: string; stock_qty: string; reorder_level: string; is_active: boolean };
const empty: Form = { name: "", sku: "", category_id: "none", cost_price: "", selling_price: "", stock_qty: "0", reorder_level: "5", is_active: true };

function Products() {
  const { data: me } = useMe();
  const qc = useQueryClient();
  const [form, setForm] = useState<Form | null>(null);
  const [q, setQ] = useState("");
  const [newCat, setNewCat] = useState("");

  const { data: products = [] } = useQuery({
    queryKey: ["all-products"],
    queryFn: async () => (await supabase.from("products").select("*, categories(name)").order("name")).data ?? [],
  });
  const { data: categories = [] } = useQuery({
    queryKey: ["categories"],
    queryFn: async () => (await supabase.from("categories").select("*").order("name")).data ?? [],
  });

  if (!me?.isManager) return <NoAccess />;

  const shown = products.filter((p) => `${p.name} ${p.sku ?? ""}`.toLowerCase().includes(q.toLowerCase()));

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!form) return;
    const row = {
      name: form.name.trim(),
      sku: form.sku.trim() || null,
      category_id: form.category_id === "none" ? null : form.category_id,
      cost_price: Number(form.cost_price || 0),
      selling_price: Number(form.selling_price || 0),
      reorder_level: Number(form.reorder_level || 0),
      is_active: form.is_active,
    };
    if (row.selling_price <= 0) { toast.error("Selling price must be above zero"); return; }
    if (form.id) {
      const { error } = await supabase.from("products").update({ ...row, updated_at: new Date().toISOString() }).eq("id", form.id);
      if (error) { toast.error(error.message); return; }
    } else {
      const { data, error } = await supabase.from("products").insert({ ...row, stock_qty: 0 }).select("id").single();
      if (error) { toast.error(error.message); return; }
      const qty = Number(form.stock_qty || 0);
      if (qty > 0) await supabase.rpc("adjust_stock", { _product_id: data.id, _change: qty, _reason: "opening", _note: "Opening stock" });
    }
    toast.success("Product saved");
    setForm(null);
    qc.invalidateQueries();
  }

  async function addCategory() {
    if (!newCat.trim()) return;
    const { error } = await supabase.from("categories").insert({ name: newCat.trim() });
    if (error) { toast.error(error.message); return; }
    setNewCat("");
    qc.invalidateQueries({ queryKey: ["categories"] });
  }

  return (
    <div>
      <PageHeader title="Products" sub={`${products.length} products · ${categories.length} categories`} action={<Button onClick={() => setForm(empty)}><Plus className="h-4 w-4" /> Add product</Button>} />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Input className="max-w-xs" placeholder="Search…" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="ml-auto flex gap-2">
          <Input className="w-44" placeholder="New category" value={newCat} onChange={(e) => setNewCat(e.target.value)} />
          <Button variant="outline" onClick={addCategory}>Add category</Button>
        </div>
      </div>
      <div className="overflow-x-auto rounded-xl border bg-card shadow-soft">
        <table className="w-full text-sm">
          <thead className="bg-surface text-left text-xs uppercase text-muted-foreground">
            <tr><th className="p-3">Product</th><th className="p-3">SKU</th><th className="p-3">Category</th><th className="p-3 text-right">Cost</th><th className="p-3 text-right">Price</th><th className="p-3 text-right">Stock</th><th className="p-3">Status</th><th className="p-3" /></tr>
          </thead>
          <tbody className="divide-y">
            {shown.map((p) => (
              <tr key={p.id}>
                <td className="p-3 font-medium">{p.name}</td>
                <td className="p-3 text-muted-foreground">{p.sku ?? "—"}</td>
                <td className="p-3">{p.categories?.name ?? "—"}</td>
                <td className="tabular p-3 text-right">{naira(p.cost_price)}</td>
                <td className="tabular p-3 text-right font-semibold">{naira(p.selling_price)}</td>
                <td className={`tabular p-3 text-right ${p.stock_qty <= p.reorder_level ? "font-semibold text-destructive" : ""}`}>{p.stock_qty}</td>
                <td className="p-3">{p.is_active ? <span className="text-success">Active</span> : <span className="text-muted-foreground">Hidden</span>}</td>
                <td className="p-3 text-right">
                  <Button size="icon" variant="ghost" onClick={() => setForm({
                    id: p.id, name: p.name, sku: p.sku ?? "", category_id: p.category_id ?? "none",
                    cost_price: String(p.cost_price), selling_price: String(p.selling_price), stock_qty: String(p.stock_qty),
                    reorder_level: String(p.reorder_level), is_active: p.is_active,
                  })}><Pencil className="h-4 w-4" /></Button>
                </td>
              </tr>
            ))}
            {shown.length === 0 && <tr><td colSpan={8} className="p-8 text-center text-muted-foreground">No products yet. Add your first one.</td></tr>}
          </tbody>
        </table>
      </div>

      <Dialog open={!!form} onOpenChange={(o) => !o && setForm(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>{form?.id ? "Edit product" : "New product"}</DialogTitle></DialogHeader>
          {form && (
            <form onSubmit={save} className="grid grid-cols-2 gap-3">
              <div className="col-span-2 space-y-1.5"><Label>Name</Label><Input required maxLength={150} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
              <div className="space-y-1.5"><Label>SKU / code</Label><Input maxLength={60} value={form.sku} onChange={(e) => setForm({ ...form, sku: e.target.value })} /></div>
              <div className="space-y-1.5">
                <Label>Category</Label>
                <Select value={form.category_id} onValueChange={(v) => setForm({ ...form, category_id: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">No category</SelectItem>
                    {categories.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5"><Label>Cost price (₦)</Label><Input type="number" min={0} step="0.01" value={form.cost_price} onChange={(e) => setForm({ ...form, cost_price: e.target.value })} /></div>
              <div className="space-y-1.5"><Label>Selling price (₦)</Label><Input type="number" min={0} step="0.01" required value={form.selling_price} onChange={(e) => setForm({ ...form, selling_price: e.target.value })} /></div>
              {!form.id && <div className="space-y-1.5"><Label>Opening stock</Label><Input type="number" min={0} value={form.stock_qty} onChange={(e) => setForm({ ...form, stock_qty: e.target.value })} /></div>}
              <div className="space-y-1.5"><Label>Reorder level</Label><Input type="number" min={0} value={form.reorder_level} onChange={(e) => setForm({ ...form, reorder_level: e.target.value })} /></div>
              <div className="col-span-2 flex items-center gap-2"><Switch checked={form.is_active} onCheckedChange={(v) => setForm({ ...form, is_active: v })} /><Label>Available for sale</Label></div>
              {form.id && <p className="col-span-2 text-xs text-muted-foreground">Change stock from the Inventory page.</p>}
              <Button className="col-span-2">Save product</Button>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
