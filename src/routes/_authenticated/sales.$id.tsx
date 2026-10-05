import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Printer } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { naira, dateTime } from "@/lib/format";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/_authenticated/sales/$id")({
  head: () => ({ meta: [{ title: "Receipt — StoreKeeper POS" }] }),
  component: ReceiptPage,
});

const methodLabel: Record<string, string> = { cash: "Cash", transfer: "Bank transfer", pos: "Card (POS)" };

function ReceiptPage() {
  const { id } = Route.useParams();
  const { data, isLoading } = useQuery({
    queryKey: ["sale", id],
    queryFn: async () => {
      const [{ data: sale, error }, { data: items }, { data: settings }] = await Promise.all([
        supabase.from("sales").select("*, customers(name, phone)").eq("id", id).maybeSingle(),
        supabase.from("sale_items").select("*").eq("sale_id", id),
        supabase.from("store_settings").select("*").eq("id", 1).maybeSingle(),
      ]);
      if (error) throw error;
      if (!sale) return null;
      const { data: seller } = await supabase.from("profiles").select("full_name").eq("id", sale.salesperson_id).maybeSingle();
      return { sale, items: items ?? [], settings, seller };
    },
  });

  if (isLoading) return <p className="text-muted-foreground">Loading…</p>;
  if (!data) return <p className="text-muted-foreground">Receipt not found.</p>;
  const { sale, items, settings, seller } = data;

  return (
    <div>
      <div className="no-print mb-6 flex justify-between">
        <Button asChild variant="ghost"><Link to="/sales"><ArrowLeft className="h-4 w-4" /> All sales</Link></Button>
        <div className="flex gap-2">
          <Button asChild variant="outline"><Link to="/pos">New sale</Link></Button>
          <Button onClick={() => window.print()}><Printer className="h-4 w-4" /> Print</Button>
        </div>
      </div>
      <div className="mx-auto max-w-sm rounded-xl border bg-card p-6 font-mono text-sm shadow-soft">
        <div className="text-center">
          <div className="font-display text-lg font-bold">{settings?.store_name}</div>
          {settings?.address && <div className="text-xs">{settings.address}</div>}
          {settings?.phone && <div className="text-xs">{settings.phone}</div>}
        </div>
        <div className="my-4 border-t border-dashed" />
        <div className="space-y-0.5 text-xs">
          <div className="flex justify-between"><span>Receipt</span><span>{sale.receipt_no}</span></div>
          <div className="flex justify-between"><span>Date</span><span>{dateTime(sale.created_at)}</span></div>
          <div className="flex justify-between"><span>Cashier</span><span>{seller?.full_name ?? "—"}</span></div>
          <div className="flex justify-between"><span>Customer</span><span>{sale.customers?.name ?? "Walk-in"}</span></div>
        </div>
        <div className="my-4 border-t border-dashed" />
        <div className="space-y-2">
          {items.map((i) => (
            <div key={i.id}>
              <div>{i.product_name}</div>
              <div className="flex justify-between text-xs text-muted-foreground"><span>{i.quantity} × {naira(i.unit_price)}</span><span>{naira(i.line_total)}</span></div>
            </div>
          ))}
        </div>
        <div className="my-4 border-t border-dashed" />
        <div className="space-y-1">
          <div className="flex justify-between"><span>Subtotal</span><span>{naira(sale.subtotal)}</span></div>
          {Number(sale.discount) > 0 && <div className="flex justify-between"><span>Discount</span><span>− {naira(sale.discount)}</span></div>}
          <div className="flex justify-between text-base font-bold"><span>TOTAL</span><span>{naira(sale.total)}</span></div>
          <div className="flex justify-between text-xs"><span>Paid ({methodLabel[sale.payment_method] ?? sale.payment_method})</span><span>{naira(sale.amount_paid)}</span></div>
          {Number(sale.change_due) > 0 && <div className="flex justify-between text-xs"><span>Change</span><span>{naira(sale.change_due)}</span></div>}
        </div>
        <div className="my-4 border-t border-dashed" />
        <p className="text-center text-xs">{settings?.receipt_footer}</p>
      </div>
    </div>
  );
}
