import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";
import { Plus, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useMe } from "@/lib/me";
import { roleLabel } from "@/lib/format";
import { createStaff, updateStaff, deleteStaff } from "@/lib/users.functions";
import { NoAccess, PageHeader } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export const Route = createFileRoute("/_authenticated/staff")({
  head: () => ({ meta: [{ title: "Staff — StoreKeeper POS" }] }),
  component: Staff,
});

function Staff() {
  const { data: me } = useMe();
  const qc = useQueryClient();
  const create = useServerFn(createStaff);
  const update = useServerFn(updateStaff);
  const del = useServerFn(deleteStaff);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [f, setF] = useState({ full_name: "", email: "", phone: "", password: "", role: "salesperson" as "admin" | "salesperson" });

  const { data: people = [] } = useQuery({
    queryKey: ["staff"],
    queryFn: async () => {
      const [{ data: profiles }, { data: roles }] = await Promise.all([
        supabase.from("profiles").select("*").order("created_at"),
        supabase.from("user_roles").select("user_id, role"),
      ]);
      return (profiles ?? []).map((p) => ({ ...p, role: roles?.find((r) => r.user_id === p.id)?.role ?? "salesperson" }));
    },
  });

  if (!me?.isManager) return <NoAccess />;

  const canManage = (role: string) => role !== "superadmin" && (role === "salesperson" || me.isSuper);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await create({ data: { ...f, phone: f.phone || undefined } });
      toast.success("Account created. Share the email and password with them.");
      setOpen(false);
      setF({ full_name: "", email: "", phone: "", password: "", role: "salesperson" });
      qc.invalidateQueries({ queryKey: ["staff"] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed");
    } finally {
      setBusy(false);
    }
  }

  async function toggle(id: string, is_active: boolean) {
    try {
      await update({ data: { user_id: id, is_active } });
      qc.invalidateQueries({ queryKey: ["staff"] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed");
    }
  }

  async function remove(id: string) {
    if (!confirm("Delete this account permanently? Their past sales stay on record.")) return;
    try {
      await del({ data: { user_id: id } });
      qc.invalidateQueries({ queryKey: ["staff"] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed");
    }
  }

  return (
    <div>
      <PageHeader title="Staff" sub={me.isSuper ? "Manage admins and salespeople." : "Manage your salespeople."} action={<Button onClick={() => setOpen(true)}><Plus className="h-4 w-4" /> Add staff</Button>} />
      <div className="overflow-x-auto rounded-xl border bg-card shadow-soft">
        <table className="w-full text-sm">
          <thead className="bg-surface text-left text-xs uppercase text-muted-foreground">
            <tr><th className="p-3">Name</th><th className="p-3">Email</th><th className="p-3">Phone</th><th className="p-3">Role</th><th className="p-3">Active</th><th className="p-3" /></tr>
          </thead>
          <tbody className="divide-y">
            {people.map((p) => (
              <tr key={p.id}>
                <td className="p-3 font-medium">{p.full_name}{p.id === me.id && <span className="ml-2 text-xs text-muted-foreground">(you)</span>}</td>
                <td className="p-3">{p.email}</td>
                <td className="p-3">{p.phone ?? "—"}</td>
                <td className="p-3"><span className="rounded-full bg-secondary px-2.5 py-0.5 text-xs font-semibold text-secondary-foreground">{roleLabel[p.role]}</span></td>
                <td className="p-3">
                  {canManage(p.role) && p.id !== me.id ? (
                    <Switch checked={p.is_active} onCheckedChange={(v) => toggle(p.id, v)} />
                  ) : (
                    <span className="text-muted-foreground">{p.is_active ? "Yes" : "No"}</span>
                  )}
                </td>
                <td className="p-3 text-right">
                  {me.isSuper && p.role !== "superadmin" && (
                    <Button size="icon" variant="ghost" onClick={() => remove(p.id)}><Trash2 className="h-4 w-4" /></Button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>New staff account</DialogTitle></DialogHeader>
          <form onSubmit={submit} className="space-y-3">
            <div className="space-y-1.5"><Label>Full name</Label><Input required maxLength={100} value={f.full_name} onChange={(e) => setF({ ...f, full_name: e.target.value })} /></div>
            <div className="space-y-1.5"><Label>Email</Label><Input type="email" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></div>
            <div className="space-y-1.5"><Label>Phone</Label><Input maxLength={30} value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></div>
            <div className="space-y-1.5"><Label>Temporary password</Label><Input type="text" required minLength={8} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></div>
            <div className="space-y-1.5">
              <Label>Role</Label>
              <Select value={f.role} onValueChange={(v) => setF({ ...f, role: v as "admin" | "salesperson" })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="salesperson">Salesperson</SelectItem>
                  {me.isSuper && <SelectItem value="admin">Admin</SelectItem>}
                </SelectContent>
              </Select>
            </div>
            <Button className="w-full" disabled={busy}>{busy ? "Creating…" : "Create account"}</Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
