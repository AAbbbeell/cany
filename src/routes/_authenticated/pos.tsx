import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Minus, Plus, Search, Trash2, UserPlus } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useMe } from "@/lib/me";
import { naira } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export const Route = createFileRoute("/_authenticated/pos")({
  head: () => ({ meta: [{ title: "Sell — StoreKeeper POS" }] }),
  component: Pos,
});

type Line = { id: string; name: string; price: number; qty: number; stock: number };

function Pos() {
  const { data: me } = useMe();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("all");
  const [cart, setCart] = useState<Line[]>([]);
  const [customer, setCustomer] = useState("walkin");
  const [discount, setDiscount] = useState("");
  const [method, setMethod] = useState("cash");
  const [paid, setPaid] = useState("");
  const [busy, setBusy] = useState(false);
  const [newCust, setNewCust] = useState(false);

  const { data: products = [] } = useQuery({
    queryKey: ["products"],
    queryFn: async () => {
      const { data, error } = await supabase.from("products").select("*, categories(name)").eq("is_active", true).order("name");
      if (error) throw error;
      return data;
    },
  });
  const { data: categories = [] } = useQuery({
    queryKey: ["categories"],
    queryFn: async () => (await supabase.from("categories").select("*").order("name")).data ?? [],
  });
  const { data: customers = [] } = useQuery({
    queryKey: ["customers"],
    queryFn: async () => (await supabase.from("customers").select("*").order("name")).data ?? [],
  });
  const { data: settings } = useQuery({
    queryKey: ["settings"],
    queryFn: async () => (await supabase.from("store_settings").select("*").eq("id", 1).maybeSingle()).data,
  });

  const shown = useMemo(
    () =>
      products.filter(
        (p) =>
          (cat === "all" || p.category_id === cat) &&
          (p.name.toLowerCase().includes(q.toLowerCase()) || (p.sku ?? "").toLowerCase().includes(q.toLowerCase())),
      ),
    [products, q, cat],
  );

  const subtotal = cart.reduce((a, l) => a + l.price * l.qty, 0);
  const disc = Number(discount || 0);
  const total = Math.max(0, subtotal - disc);
  const maxDisc = me?.isManager ? subtotal : (subtotal * Number(settings?.max_discount_percent ?? 0)) / 100;
  const paidNum = method === "cash" ? Number(paid || 0) : total;
  const change = paidNum - total;

  function add(p: (typeof products)[number]) {
    setCart((c) => {
      const ex = c.find((l) => l.id === p.id);
      if (ex) {
        if (ex.qty >= p.stock_qty) { toast.error("Not enough stock"); return c; }
        return c.map((l) => (l.id === p.id ? { ...l, qty: l.qty + 1 } : l));
      }
      if (p.stock_qty < 1) { toast.error("Out of stock"); return c; }
      return [...c, { id: p.id, name: p.name, price: Number(p.selling_price), qty: 1, stock: p.stock_qty }];
    });
  }
  const setQty = (id: string, qty: number) =>
    setCart((c) => c.flatMap((l) => (l.id !== id ? [l] : qty <= 0 ? [] : [{ ...l, qty: Math.min(qty, l.stock) }])));

  async function checkout() {
    if (!cart.length) return;
    if (disc > maxDisc) { toast.error(`Maximum discount is ${naira(maxDisc)}`); return; }
    if (paidNum < total) { toast.error("Amount paid is less than the total"); return; }
    setBusy(true);
    const { data, error } = await supabase.rpc("create_sale", {
      _items: cart.map((l) => ({ product_id: l.id, quantity: l.qty })),
      _customer_id: customer === "walkin" ? (null as unknown as string) : customer,
      _discount: disc,
      _payment_method: method,
      _amount_paid: paidNum,
    });
    setBusy(false);
    if (error) { toast.error(error.message); return; }
    toast.success("Sale completed");
    setCart([]); setDiscount(""); setPaid(""); setCustomer("walkin");
    qc.invalidateQueries();
    navigate({ to: "/sales/$id", params: { id: data as string } });
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
      <section>
        <div className="mb-4 flex flex-wrap gap-3">
          <div className="relative min-w-56 flex-1">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input className="pl-9" placeholder="Search products or SKU…" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <Select value={cat} onValueChange={setCat}>
            <SelectTrigger className="w-44"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All categories</SelectItem>
              {categories.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
          {shown.map((p) => (
            <button
              key={p.id}
              onClick={() => add(p)}
              disabled={p.stock_qty < 1}
              className="rounded-xl border bg-card p-4 text-left shadow-soft transition hover:border-primary disabled:opacity-50"
            >
              <div className="line-clamp-2 min-h-10 text-sm font-semibold">{p.name}</div>
              <div className="mt-1 text-xs text-muted-foreground">{p.categories?.name ?? "—"}</div>
              <div className="mt-3 flex items-end justify-between">
                <span className="tabular font-display font-semibold text-primary">{naira(p.selling_price)}</span>
                <span className={`text-xs ${p.stock_qty <= p.reorder_level ? "font-semibold text-destructive" : "text-muted-foreground"}`}>
                  {p.stock_qty} in stock
                </span>
              </div>
            </button>
          ))}
          {shown.length === 0 && <p className="col-span-full py-10 text-center text-muted-foreground">No products found.</p>}
        </div>
      </section>

      <aside className="h-fit rounded-2xl border bg-card p-5 shadow-soft lg:sticky lg:top-8">
        <h2 className="font-semibold">Cart</h2>
        <div className="mt-3 max-h-72 space-y-2 overflow-y-auto">
          {cart.map((l) => (
            <div key={l.id} className="flex items-center gap-2 rounded-lg bg-surface p-2">
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium">{l.name}</div>
                <div className="tabular text-xs text-muted-foreground">{naira(l.price)} × {l.qty} = {naira(l.price * l.qty)}</div>
              </div>
              <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => setQty(l.id, l.qty - 1)}><Minus className="h-3 w-3" /></Button>
              <span className="tabular w-6 text-center text-sm">{l.qty}</span>
              <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => setQty(l.id, l.qty + 1)}><Plus className="h-3 w-3" /></Button>
              <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => setQty(l.id, 0)}><Trash2 className="h-3 w-3" /></Button>
            </div>
          ))}
          {cart.length === 0 && <p className="py-6 text-center text-sm text-muted-foreground">Tap a product to add it.</p>}
        </div>

        <div className="mt-4 space-y-3">
          <div className="space-y-1.5">
            <Label>Customer</Label>
            <div className="flex gap-2">
              <Select value={customer} onValueChange={setCustomer}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="walkin">Walk-in customer</SelectItem>
                  {customers.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}{c.phone ? ` · ${c.phone}` : ""}</SelectItem>)}
                </SelectContent>
              </Select>
              <Button size="icon" variant="outline" onClick={() => setNewCust(true)} title="New customer"><UserPlus className="h-4 w-4" /></Button>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Discount (₦)</Label>
              <Input type="number" min={0} value={discount} onChange={(e) => setDiscount(e.target.value)} placeholder="0" />
            </div>
            <div className="space-y-1.5">
              <Label>Payment</Label>
              <Select value={method} onValueChange={setMethod}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="cash">Cash</SelectItem>
                  <SelectItem value="transfer">Bank transfer</SelectItem>
                  <SelectItem value="pos">Card (POS)</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          {!me?.isManager && subtotal > 0 && (
            <p className="text-xs text-muted-foreground">You can give up to {naira(maxDisc)} discount.</p>
          )}
          {method === "cash" && (
            <div className="space-y-1.5">
              <Label>Cash received (₦)</Label>
              <Input type="number" min={0} value={paid} onChange={(e) => setPaid(e.target.value)} placeholder={String(total)} />
            </div>
          )}
        </div>

        <div className="tabular mt-5 space-y-1 border-t pt-4 text-sm">
          <Row k="Subtotal" v={naira(subtotal)} />
          <Row k="Discount" v={`− ${naira(disc)}`} />
          <div className="flex justify-between pt-1 font-display text-xl font-semibold"><span>Total</span><span>{naira(total)}</span></div>
          {method === "cash" && paid && <Row k="Change" v={naira(Math.max(0, change))} />}
        </div>
        <Button className="mt-4 w-full" size="lg" disabled={!cart.length || busy} onClick={checkout}>
          {busy ? "Processing…" : `Charge ${naira(total)}`}
        </Button>
      </aside>

      <NewCustomerDialog
        open={newCust}
        onOpenChange={setNewCust}
        onCreated={(id) => { qc.invalidateQueries({ queryKey: ["customers"] }); setCustomer(id); }}
      />
    </div>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return <div className="flex justify-between text-muted-foreground"><span>{k}</span><span>{v}</span></div>;
}

export function NewCustomerDialog({ open, onOpenChange, onCreated }: { open: boolean; onOpenChange: (o: boolean) => void; onCreated: (id: string) => void }) {
  const { data: me } = useMe();
  const [f, setF] = useState({ name: "", phone: "", email: "" });
  async function save(e: React.FormEvent) {
    e.preventDefault();
    const { data, error } = await supabase
      .from("customers")
      .insert({ name: f.name.trim(), phone: f.phone.trim() || null, email: f.email.trim() || null, created_by: me!.id })
      .select("id")
      .single();
    if (error) { toast.error(error.message); return; }
    toast.success("Customer added");
    setF({ name: "", phone: "", email: "" });
    onOpenChange(false);
    onCreated(data.id);
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader><DialogTitle>New customer</DialogTitle></DialogHeader>
        <form onSubmit={save} className="space-y-3">
          <div className="space-y-1.5"><Label>Name</Label><Input required maxLength={100} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></div>
          <div className="space-y-1.5"><Label>Phone</Label><Input maxLength={30} value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></div>
          <div className="space-y-1.5"><Label>Email</Label><Input type="email" maxLength={255} value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></div>
          <Button className="w-full">Save customer</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
