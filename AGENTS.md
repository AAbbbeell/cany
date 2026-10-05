<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

# Project rules

- Roles live in `user_roles` and are checked in SQL via `has_role`/`is_manager`; never trust client role state for access — RLS and server functions enforce it.
- Staff accounts are created only via server functions using the admin client after verifying the caller's role; there is no public sign-up (first-run setup creates the single superadmin).
- Sales and stock changes go through the `create_sale` / `adjust_stock` database functions so stock updates are atomic and audited in `stock_movements`.
- App pages live under `src/routes/_authenticated/` (client-only, `ssr: false`) and read data with the browser client + TanStack Query.
