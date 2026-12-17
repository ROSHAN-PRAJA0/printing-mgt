# PrintFlow

PrintFlow manages customer orders, multi-workshop production, artwork, pickup and payment for a flex-printing business. This edition runs locally with seeded data and demo sign-in.

## Run locally

Use Node.js 22.13+ or 24 and npm.

```bash
npm install
npm run dev
```

Open the local address printed by Vite. The default data provider is `mock`. To set it explicitly, copy `.env.example` to `.env.local`.

## Demo accounts

All six seeded accounts start with password `PrintFlow123`. Quick demo sign-in is on the login screen. **Demo workspace** in the sidebar switches the account for the current tab.

| Role | Email | Workshop |
| --- | --- | --- |
| Administrator | `admin@printflow.demo` | |
| Workshop 1 | `workshop1@printflow.demo` | Apex Print Works |
| Workshop 2 | `workshop2@printflow.demo` | Metro Flex Studio |
| Workshop 3 | `workshop3@printflow.demo` | Precision Signage |
| Workshop 4 | `workshop4@printflow.demo` | Colourline Graphics |
| Workshop 5 | `workshop5@printflow.demo` | Pixel Print House |

New workshops get an account when created. Its initial demo password is `PrintFlow123`. The workshop operator can change it from Profile. An administrator can restore the initial password from the workshop details page.

## Demo workflow

1. In the admin workspace, add a customer and create an order. Add one or more jobs, choose customer selling rates and separate workshop production rates, upload artwork and allocate jobs to active workshops.
2. Open the same address in other tabs and sign in as the assigned workshops. Start each job and mark it ready. The admin and the customer tracking page update from the same stored records.
3. Copy the order's tracking link or open an encoded WhatsApp draft. Pickup becomes available once every non-cancelled job is ready. Use **Record payment** for advances and installments, or **Payment done** after pickup.
4. Each job stores a separate workshop rate (per area, per piece, or fixed job) and the workshop portal displays its own job value. Admin order details show workshop cost and estimated gross margin. The payment history records receipts and full reversals. Confirm refunds outside PrintFlow, then record the reversal before cancelling an order with received funds.
5. **Settings → Reset demo data** restores seed records and accounts and removes locally uploaded artwork after confirmation.

## Project architecture

```text
src/
  api/          Typed HTTP client (ApiClient) & REST repository (createHttpRepository)
  config/       Zod-validated environment configuration (src/config/env.ts)
  domain/       Pure models, structured errors (errors.ts), pricing & validation (rules.ts)
  data/         Repository interface & local mock implementation (LocalStorage + IndexedDB)
  services/     Provider selection (provider.ts) & pure business selectors (selectors.ts)
  state/        Centralized session & toast reducer + TanStack Query hooks (appStore.tsx)
  components/   Modular UI primitives, FilterButtons, ErrorBoundary, layout, artwork, PDF preview
  pages/        Thin route views separated from business logic
  utils/        CSV export and formatting helpers
tests/
  unit/         Unit tests for domain rules, errors, env config, and business selectors
  integration/  Integration tests for multi-workshop workflows and HTTP API client
  e2e/          Playwright end-to-end tests
```

## Data and implementation

The first load creates 20 customers, 40 orders, 80 jobs and five workshops, plus sample artwork, payments, alerts and status histories. LocalStorage persists business records. IndexedDB stores uploaded files, with binary-buffer storage for engines that reject Blob writes. The shared repository supplies admin, workshop and purpose-built public projections, and BroadcastChannel and browser storage events update open tabs. Tabs keep independent sessions.

`src/pages` and reusable components call TanStack Query hooks in `src/state/appStore.tsx`, pure selectors in `src/services/selectors.ts`, and the active repository in `src/services/provider.ts` (switchable between `mock` and `api` via `VITE_DATA_PROVIDER`). `src/data/repository.ts` defines the provider contract. `src/domain` holds related types, structured errors, validation, currency and state rules. Monetary values in the ledger are integer paise. Job amounts round once, before summing. Reports use Asia/Kolkata date boundaries.

See [the Node/Express and Supabase integration guide](api/README.md) for the future backend. The mock provider stays independent of the API.

## Demo limitations

- Demo passwords, session IDs and the browser's stored records are accessible to a person who controls that browser profile. Route guards and data projections demonstrate the intended role access. Use synthetic data in this edition.
- Tracking links require the same browser profile and origin as the stored order. Opening a link on another device, private browser or a different Vite port does not carry the order over. WhatsApp opens a draft for manual sharing.
- Files live in local browser storage and are limited to 100 MB per file, subject to browser quota. PNG, JPEG, WebP and PDF preview inline. Other artwork formats remain downloadable. Closing a tab during an in-progress upload or browser storage failure can leave unused blobs until demo reset. Previous job artwork versions are kept for admin reference.
- Web Locks serialize cross-tab writes on supported browsers. A same-tab queue covers browsers without Web Locks. Concurrent writes on those browsers can conflict. Use one editing tab at a time in that environment.
- The demo works on localhost or another secure origin. Vite serves the application; this project has no service worker for cold offline navigation.

## Verification commands

```bash
npm run lint
npm run typecheck
npm run test:unit
npm run test:integration
npm test
npx playwright install chromium
npm run test:e2e
npm run build
npm run preview
```

To use an installed Chromium browser with Playwright, set `PRINTFLOW_CHROME` to its executable path. Set `PRINTFLOW_TEST_BROWSER` to `firefox` or `webkit` to use an installed Playwright browser for that engine. To run the browser tests against an already running instance, set `PRINTFLOW_TEST_URL` to its origin.


## Verification results

- ESLint, TypeScript, the production build, and all 12 Vitest cases passed. npm audit reported zero known vulnerabilities for the installed lockfile. The production build emitted upstream Zod annotation warnings and completed successfully.
- Playwright covered the full three-workshop order, permitted artwork access, PDF pagination and file download, cross-tab tracking, payment and refresh persistence, plus customer validation, reports, token replacement, demo reset and provisioning an additional workshop.
- Chrome and Edge passed all six scenarios. Firefox passed five scenarios and skips mobile touch emulation. Playwright WebKit passed the five other scenarios and the three-workshop workflow on rerun after allowing a longer test timeout.
- The responsive test checked 320, 375, 390, 430, 768, 1024, 1280, 1440 and 1920 px. Touch checks used Playwright's Pixel 7 and iPhone 13 emulation on Windows.
