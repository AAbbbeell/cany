import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { Download, Pencil, Plus, Upload } from "lucide-react";
import Papa from "papaparse";
import readXlsxFile from "read-excel-file/browser";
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
type ImportRow = {
  sourceRow: number;
  name: string;
  sku: string | null;
  category: string;
  category_id: string | null;
  cost_price: number;
  selling_price: number;
  stock_qty: number;
  reorder_level: number;
  is_active: boolean;
  errors: string[];
};

const importHeaderAliases: Record<string, string[]> = {
  name: ["name", "productname"],
  sku: ["sku", "code", "productcode"],
  category: ["category", "categoryname"],
  cost_price: ["costprice", "cost"],
  selling_price: ["sellingprice", "price"],
  stock_qty: ["stockqty", "stock", "openingstock"],
  reorder_level: ["reorderlevel", "reorderpoint"],
  is_active: ["isactive", "active", "availableforsale"],
};

function parseImportNumber(value: unknown, label: string, fallback: number, errors: string[], integer = false) {
  const text = String(value ?? "").trim();
  if (!text) return fallback;
  const number = Number(text.replace(/[₦,\s]/g, ""));
  if (!Number.isFinite(number) || number < 0 || (integer && !Number.isInteger(number))) {
    errors.push(`${label} must be a non-negative${integer ? " whole" : ""} number.`);
    return fallback;
  }
  return number;
}

function parseProductImport(rows: unknown[][], categories: { id: string; name: string }[], products: { sku: string | null }[]): ImportRow[] {
  if (!rows.length) throw new Error("The spreadsheet is empty.");
  if (rows.length > 501) throw new Error("Import up to 500 products at a time.");

  const positions = new Map<string, number>();
  rows[0].forEach((value, index) => {
    const header = String(value ?? "").trim().toLowerCase().replace(/[^a-z0-9]/g, "");
    for (const [field, aliases] of Object.entries(importHeaderAliases)) {
      if (aliases.includes(header) && !positions.has(field)) positions.set(field, index);
    }
  });
  const missing = ["name", "selling_price"].filter((field) => !positions.has(field));
  if (missing.length) throw new Error(`Missing required column${missing.length > 1 ? "s" : ""}: ${missing.map((field) => field === "name" ? "Name" : "Selling Price").join(", ")}.`);

  const categoryIds = new Map(categories.map((category) => [category.name.trim().toLowerCase(), category.id]));
  const knownSkus = new Set(products.map((product) => product.sku?.trim().toLowerCase()).filter((sku): sku is string => !!sku));
  const importedSkus = new Set<string>();
  const result: ImportRow[] = [];

  rows.slice(1).forEach((source, index) => {
    if (source.every((value) => String(value ?? "").trim() === "")) return;
    const value = (field: string) => {
      const position = positions.get(field);
      return position === undefined ? "" : source[position];
    };
    const errors: string[] = [];
    const name = String(value("name") ?? "").trim();
    const skuText = String(value("sku") ?? "").trim();
    const category = String(value("category") ?? "").trim();
    const categoryId = category ? categoryIds.get(category.toLowerCase()) : null;
    const costPrice = parseImportNumber(value("cost_price"), "Cost price", 0, errors);
    const sellingPrice = parseImportNumber(value("selling_price"), "Selling price", 0, errors);
    const stockQty = parseImportNumber(value("stock_qty"), "Opening stock", 0, errors, true);
    const reorderLevel = parseImportNumber(value("reorder_level"), "Reorder level", 5, errors, true);
    const activeText = String(value("is_active") ?? "").trim().toLowerCase();
    let isActive = true;

    if (!name) errors.push("Name is required.");
    if (name.length > 150) errors.push("Name must be 150 characters or fewer.");
    if (skuText.length > 60) errors.push("SKU must be 60 characters or fewer.");
    if (sellingPrice <= 0) errors.push("Selling price must be above zero.");
    if (category && !categoryId) errors.push(`Category \"${category}\" does not exist.`);
    if (skuText) {
      const normalizedSku = skuText.toLowerCase();
      if (knownSkus.has(normalizedSku) || importedSkus.has(normalizedSku)) errors.push(`SKU \"${skuText}\" already exists.`);
    }
    if (["false", "0", "no", "inactive"].includes(activeText)) isActive = false;
    else if (activeText && !["true", "1", "yes", "active"].includes(activeText)) errors.push("Active must be true/false, yes/no, or active/inactive.");
    if (skuText && !errors.length) importedSkus.add(skuText.toLowerCase());

    result.push({
      sourceRow: index + 2,
      name,
      sku: skuText || null,
      category,
      category_id: categoryId,
      cost_price: costPrice,
      selling_price: sellingPrice,
      stock_qty: stockQty,
      reorder_level: reorderLevel,
      is_active: isActive,
      errors,
    });
  });

  if (!result.length) throw new Error("No product rows found in the spreadsheet.");
  return result;
}

async function readProductImport(file: File): Promise<unknown[][]> {
  if (file.name.toLowerCase().endsWith(".csv")) {
    const parsed = Papa.parse<unknown[]>(await file.text(), { skipEmptyLines: "greedy" });
    if (parsed.errors.length) throw new Error(parsed.errors[0].message);
    return parsed.data;
  }
  return readXlsxFile(file);
}

function Products() {
  const { data: me } = useMe();
  const qc = useQueryClient();
  const [form, setForm] = useState<Form | null>(null);
  const [q, setQ] = useState("");
  const [newCat, setNewCat] = useState("");
  const [importOpen, setImportOpen] = useState(false);
  const [importRows, setImportRows] = useState<ImportRow[]>([]);
  const [importing, setImporting] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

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
  const validImportRows = importRows.filter((row) => row.errors.length === 0);

  async function selectImportFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) { toast.error("Choose a spreadsheet smaller than 10 MB."); return; }
    if (!/\.(xlsx|csv)$/i.test(file.name)) { toast.error("Choose an .xlsx or .csv file."); return; }

    try {
      const rows = await readProductImport(file);
      setImportRows(parseProductImport(rows, categories, products));
      setImportOpen(true);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not read this spreadsheet.");
    }
  }

  function downloadImportTemplate() {
    const csv = [
      "Name,SKU,Category,Cost Price,Selling Price,Opening Stock,Reorder Level,Active",
      "Example product,SKU-001,,0,1200,0,5,true",
    ].join("\r\n");
    const url = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "products-template.csv";
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
  }

  async function importProducts() {
    if (!validImportRows.length) return;
    setImporting(true);
    let imported = 0;
    let failed = 0;
    let stockErrors = 0;

    try {
      for (let index = 0; index < validImportRows.length; index += 5) {
        const batch = validImportRows.slice(index, index + 5);
        const results = await Promise.all(batch.map(async (row) => {
          try {
            const { data, error } = await supabase.from("products").insert({
              name: row.name,
              sku: row.sku,
              category_id: row.category_id,
              cost_price: row.cost_price,
              selling_price: row.selling_price,
              stock_qty: 0,
              reorder_level: row.reorder_level,
              is_active: row.is_active,
            }).select("id").single();
            if (error) return { imported: false, stockError: false };
            if (row.stock_qty > 0) {
              const { error: stockError } = await supabase.rpc("adjust_stock", {
                _product_id: data.id,
                _change: row.stock_qty,
                _reason: "opening",
                _note: "Opening stock from product import",
              });
              if (stockError) return { imported: true, stockError: true };
            }
            return { imported: true, stockError: false };
          } catch {
            return { imported: false, stockError: false };
          }
        }));
        imported += results.filter((result) => result.imported).length;
        failed += results.filter((result) => !result.imported).length;
        stockErrors += results.filter((result) => result.stockError).length;
      }
      qc.invalidateQueries();
      setImportOpen(false);
      if (imported) toast.success(`${imported} product${imported === 1 ? "" : "s"} imported.`);
      if (failed || stockErrors) {
        toast.error(`${failed} product${failed === 1 ? "" : "s"} failed; ${stockErrors} added without opening stock.`);
      }
    } finally {
      setImporting(false);
    }
  }

  function openImportTemplate() {
    downloadImportTemplate();
  }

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
      <PageHeader title="Products" sub={`${products.length} products · ${categories.length} categories`} action={
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={openImportTemplate}><Download className="h-4 w-4" /> CSV template</Button>
          <Button variant="outline" onClick={() => fileInput.current?.click()}><Upload className="h-4 w-4" /> Import spreadsheet</Button>
          <Button onClick={() => setForm(empty)}><Plus className="h-4 w-4" /> Add product</Button>
          <input ref={fileInput} type="file" accept=".xlsx,.csv" className="hidden" aria-label="Choose product spreadsheet" onChange={selectImportFile} />
        </div>
      } />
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

      <Dialog open={importOpen} onOpenChange={setImportOpen}>
        <DialogContent className="max-w-5xl">
          <DialogHeader><DialogTitle>Import products</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              {validImportRows.length} ready to import · {importRows.length - validImportRows.length} with errors
            </p>
            <div className="max-h-[55vh] overflow-auto rounded-md border">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-surface text-left text-xs uppercase text-muted-foreground">
                  <tr><th className="p-2">Row</th><th className="p-2">Product</th><th className="p-2">SKU</th><th className="p-2">Category</th><th className="p-2 text-right">Price</th><th className="p-2 text-right">Stock</th><th className="p-2">Check</th></tr>
                </thead>
                <tbody className="divide-y">
                  {importRows.slice(0, 50).map((row) => (
                    <tr key={row.sourceRow}>
                      <td className="p-2 text-muted-foreground">{row.sourceRow}</td>
                      <td className="p-2 font-medium">{row.name || "—"}</td>
                      <td className="p-2 text-muted-foreground">{row.sku ?? "—"}</td>
                      <td className="p-2">{row.category || "—"}</td>
                      <td className="tabular p-2 text-right">{naira(row.selling_price)}</td>
                      <td className="tabular p-2 text-right">{row.stock_qty}</td>
                      <td className={`max-w-64 p-2 text-xs ${row.errors.length ? "text-destructive" : "text-success"}`}>
                        {row.errors.length ? row.errors.join(" ") : "Ready"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {importRows.length > 50 && <p className="text-xs text-muted-foreground">Showing the first 50 of {importRows.length} rows.</p>}
            <div className="flex justify-end gap-2">
              <Button variant="outline" disabled={importing} onClick={() => setImportOpen(false)}>Cancel</Button>
              <Button disabled={importing || !validImportRows.length} onClick={importProducts}>
                {importing ? "Importing…" : `Import ${validImportRows.length} products`}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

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
