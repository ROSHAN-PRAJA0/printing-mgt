# Supabase Multi-Project Setup (`shiva_radium` Schema)

To keep **Shiva Radium & Digital** completely isolated from `public`, `pallet`, and any other project in the same Supabase database:

## 1. Run the Migration
1. Open your Supabase project (`MultiProject`) → **SQL Editor**.
2. Paste and run [`migrations/001_shiva_radium_schema.sql`](migrations/001_shiva_radium_schema.sql).
3. In **Table Editor**, use the top-left schema dropdown (next to `schema public` / `pallet`) and select **`shiva_radium`** to view all tables (`settings`, `workshops`, `users`, `customers`, `orders`, `jobs`, `artwork`, `payments`, `history`, `notices`, `idempotency_requests`).

## 2. Expose the `shiva_radium` Schema (for REST / PostgREST)
1. Go to **Project Settings → Data API (API Settings) → Exposed schemas**.
2. Add `shiva_radium` to the list alongside `public` and `pallet`.
3. Set `VITE_DB_SCHEMA=shiva_radium` in `.env.local` (this is also the default in [`src/config/env.ts`](../src/config/env.ts)).
4. If connecting from a Node/Express backend using `pg` or Prisma/Drizzle, configure the connection or schema prefix to `shiva_radium` (`SET search_path TO shiva_radium, public;`).
