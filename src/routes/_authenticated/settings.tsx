import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useMe } from "@/lib/me";
import { NoAccess, PageHeader } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export const Route = createFileRoute("/_authenticated/settings")({
  head: () => ({ meta: [{ title: "Store settings — StoreKeeper POS" }] }),
  component: Settings,
});

function Settings() {
  const { data: me } = useMe();
  const qc = useQueryClient();
  const { data } = useQuery({
    queryKey: ["settings"],
    queryFn: async () => (await supabase.from("store_settings").select("*").eq("id", 1).maybeSingle()).data,
  });
  const [f, setF] = useState({ store_name: "", address: "", phone: "", receipt_footer: "", max_discount_percent: "10" });
  useEffect(() => {
    if (data) setF({ store_name: data.store_name, address: data.address ?? "", phone: data.phone ?? "", receipt_footer: data.receipt_footer ?? "", max_discount_percent: String(data.max_discount_percent) });
  }, [data]);

  if (!me?.isSuper) return <NoAccess />;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const pct = Number(f.max_discount_percent);
    if (pct < 0 || pct > 100) { toast.error("Discount limit must be 0–100%"); return; }
    const { error } = await supabase.from("store_settings").update({
      store_name: f.store_name.trim(), address: f.address.trim() || null, phone: f.phone.trim() || null,
      receipt_footer: f.receipt_footer.trim() || null, max_discount_percent: pct,
    }).eq("id", 1);
    if (error) { toast.error(error.message); return; }
    toast.success("Settings saved");
    qc.invalidateQueries({ queryKey: ["settings"] });
  }

  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });

  return (
    <div className="max-w-xl">
      <PageHeader title="Store settings" sub="Shown on every receipt." />
      <form onSubmit={save} className="space-y-4 rounded-xl border bg-card p-6 shadow-soft">
        <div className="space-y-1.5"><Label>Store name</Label><Input required maxLength={100} value={f.store_name} onChange={set("store_name")} /></div>
        <div className="space-y-1.5"><Label>Address</Label><Input maxLength={200} value={f.address} onChange={set("address")} /></div>
        <div className="space-y-1.5"><Label>Phone</Label><Input maxLength={30} value={f.phone} onChange={set("phone")} /></div>
        <div className="space-y-1.5"><Label>Receipt message</Label><Input maxLength={200} value={f.receipt_footer} onChange={set("receipt_footer")} /></div>
        <div className="space-y-1.5"><Label>Max discount salespeople can give (%)</Label><Input type="number" min={0} max={100} value={f.max_discount_percent} onChange={set("max_discount_percent")} /></div>
        <Button>Save settings</Button>
      </form>
    </div>
  );
}
