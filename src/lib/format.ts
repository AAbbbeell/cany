const ngn = new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", maximumFractionDigits: 2 });

export const naira = (n: number | string | null | undefined) => ngn.format(Number(n ?? 0));

export const dateTime = (d: string) =>
  new Date(d).toLocaleString("en-NG", { dateStyle: "medium", timeStyle: "short" });

export const roleLabel: Record<string, string> = {
  superadmin: "Superadmin",
  admin: "Admin",
  salesperson: "Salesperson",
};
