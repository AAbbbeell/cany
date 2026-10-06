import { createFileRoute, Link } from "@tanstack/react-router";
import { ShoppingCart, Boxes, Receipt, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "StoreKeeper POS — Sell, track stock, grow" },
      { name: "description", content: "Fast checkout, live stock levels, receipts and staff roles for your store." },
      { property: "og:title", content: "StoreKeeper POS — Sell, track stock, grow" },
      { property: "og:description", content: "Fast checkout, live stock levels, receipts and staff roles for your store." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Index,
});

const features = [
  { icon: ShoppingCart, title: "Quick checkout", text: "Search, add to cart and take payment in seconds." },
  { icon: Boxes, title: "Live stock", text: "Every sale updates stock. Low items are flagged." },
  { icon: Receipt, title: "Receipts", text: "Printable receipts for every sale." },
  { icon: ShieldCheck, title: "Staff roles", text: "Superadmin, Admin and Salesperson access." },
];

function Index() {
  return (
    <div className="min-h-screen bg-background">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-6 py-6">
        <div className="flex items-center gap-2 font-display text-lg font-semibold">
          <img src="/cany-logo.png" alt="" aria-hidden="true" className="h-9 w-9 shrink-0 rounded-lg object-contain" />
          StoreKeeper
        </div>
        <Button asChild variant="outline"><Link to="/auth">Sign in</Link></Button>
      </header>
      <main className="mx-auto max-w-6xl px-6 pb-24 pt-16">
        <div className="max-w-2xl">
          <span className="rounded-full bg-accent px-3 py-1 text-xs font-semibold text-accent-foreground">Point of sale · Inventory · Staff</span>
          <h1 className="mt-6 text-5xl font-bold leading-tight md:text-6xl">Run your shop counter with calm and clarity.</h1>
          <p className="mt-5 text-lg text-muted-foreground">Sell, keep stock right and see how the business is doing — all in Naira, all in one place.</p>
          <div className="mt-8 flex gap-3">
            <Button asChild size="lg"><Link to="/auth">Open the store</Link></Button>
          </div>
        </div>
        <div className="mt-20 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {features.map((f) => (
            <div key={f.title} className="rounded-xl border bg-card p-6 shadow-soft">
              <f.icon className="h-6 w-6 text-primary" />
              <h3 className="mt-4 font-semibold">{f.title}</h3>
              <p className="mt-1 text-sm text-muted-foreground">{f.text}</p>
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}
