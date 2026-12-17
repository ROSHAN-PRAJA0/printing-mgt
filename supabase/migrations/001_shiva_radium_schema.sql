-- ============================================================================
-- Shiva Radium & Digital (PrintFlow) — Isolated Supabase / PostgreSQL Schema
-- ============================================================================
-- Safe to run in a multi-project database (e.g. alongside `public` & `pallet`).
-- All objects are scoped exclusively inside the `shiva_radium` schema.
-- ============================================================================

CREATE SCHEMA IF NOT EXISTS shiva_radium;

-- Enums scoped inside `shiva_radium`
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_type t
    JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE t.typname = 'job_status' AND n.nspname = 'shiva_radium'
  ) THEN
    CREATE TYPE shiva_radium.job_status AS ENUM (
      'PENDING', 'ASSIGNED', 'WORKING', 'READY', 'PICKED_UP', 'CANCELLED'
    );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_type t
    JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE t.typname = 'pricing_method' AND n.nspname = 'shiva_radium'
  ) THEN
    CREATE TYPE shiva_radium.pricing_method AS ENUM ('area', 'quantity', 'fixed');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_type t
    JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE t.typname = 'dimension_unit' AND n.nspname = 'shiva_radium'
  ) THEN
    CREATE TYPE shiva_radium.dimension_unit AS ENUM ('ft', 'in', 'cm', 'm');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_type t
    JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE t.typname = 'payment_method' AND n.nspname = 'shiva_radium'
  ) THEN
    CREATE TYPE shiva_radium.payment_method AS ENUM ('Cash', 'UPI', 'Bank');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_type t
    JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE t.typname = 'user_role' AND n.nspname = 'shiva_radium'
  ) THEN
    CREATE TYPE shiva_radium.user_role AS ENUM ('admin', 'workshop');
  END IF;
END $$;

-- Order number sequence (PF-00141 onwards)
CREATE SEQUENCE IF NOT EXISTS shiva_radium.order_number_seq START WITH 141 INCREMENT BY 1;

-- 1. Business settings (singleton row id = 1)
CREATE TABLE IF NOT EXISTS shiva_radium.settings (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  name text NOT NULL,
  phone text NOT NULL CHECK (phone ~ '^[0-9]{10}$'),
  email text NOT NULL,
  address text NOT NULL DEFAULT '',
  products text[] NOT NULL CHECK (cardinality(products) >= 1),
  logo_storage_path text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2. Workshops
CREATE TABLE IF NOT EXISTS shiva_radium.workshops (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  contact text NOT NULL,
  mobile text NOT NULL CHECK (mobile ~ '^[0-9]{10}$'),
  email text NOT NULL UNIQUE,
  address text NOT NULL DEFAULT '',
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 3. Application users (linked to Supabase Auth UUID or standalone auth)
CREATE TABLE IF NOT EXISTS shiva_radium.users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_user_id uuid UNIQUE,
  name text NOT NULL,
  email text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  role shiva_radium.user_role NOT NULL,
  workshop_id uuid REFERENCES shiva_radium.workshops(id) ON DELETE SET NULL,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT users_workshop_role_chk CHECK (
    (role = 'admin' AND workshop_id IS NULL) OR
    (role = 'workshop' AND workshop_id IS NOT NULL)
  )
);

-- 4. Customers
CREATE TABLE IF NOT EXISTS shiva_radium.customers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  mobile text NOT NULL UNIQUE CHECK (mobile ~ '^[0-9]{10}$'),
  company text NOT NULL DEFAULT '',
  address text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 5. Orders (stores only token_hash, never plaintext tracking token)
CREATE TABLE IF NOT EXISTS shiva_radium.orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  number text NOT NULL UNIQUE DEFAULT (
    'PF-' || lpad(nextval('shiva_radium.order_number_seq')::text, 5, '0')
  ),
  customer_id uuid NOT NULL REFERENCES shiva_radium.customers(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  due_date date,
  token_hash text NOT NULL UNIQUE,
  version integer NOT NULL DEFAULT 1,
  next_job integer NOT NULL DEFAULT 1,
  picked_up_at timestamptz,
  picked_up_by uuid REFERENCES shiva_radium.users(id) ON DELETE SET NULL
);

-- 6. Printing Jobs
CREATE TABLE IF NOT EXISTS shiva_radium.jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES shiva_radium.orders(id) ON DELETE CASCADE,
  number text NOT NULL UNIQUE,
  product text NOT NULL,
  width numeric(12, 4) NOT NULL DEFAULT 0 CHECK (width >= 0),
  height numeric(12, 4) NOT NULL DEFAULT 0 CHECK (height >= 0),
  unit shiva_radium.dimension_unit NOT NULL DEFAULT 'ft',
  quantity integer NOT NULL CHECK (quantity >= 1 AND quantity <= 10000),
  material text NOT NULL DEFAULT '',
  pricing shiva_radium.pricing_method NOT NULL DEFAULT 'area',
  billing_unit shiva_radium.dimension_unit NOT NULL DEFAULT 'ft',
  rate_paise bigint NOT NULL CHECK (rate_paise >= 0),
  workshop_rate_paise bigint NOT NULL DEFAULT 0 CHECK (workshop_rate_paise >= 0),
  instructions text NOT NULL DEFAULT '',
  workshop_id uuid REFERENCES shiva_radium.workshops(id) ON DELETE SET NULL,
  status shiva_radium.job_status NOT NULL DEFAULT 'PENDING',
  due_date date,
  started_at timestamptz,
  ready_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 7. Artwork Metadata (files stored in private Storage bucket)
CREATE TABLE IF NOT EXISTS shiva_radium.artwork (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id uuid NOT NULL REFERENCES shiva_radium.jobs(id) ON DELETE CASCADE,
  name text NOT NULL,
  size_bytes bigint NOT NULL CHECK (size_bytes > 0),
  mime_type text NOT NULL,
  storage_path text NOT NULL,
  uploaded_at timestamptz NOT NULL DEFAULT now(),
  removed_at timestamptz
);

-- 8. Append-Only Payment Ledger (all amounts in integer paise)
CREATE TABLE IF NOT EXISTS shiva_radium.payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES shiva_radium.orders(id) ON DELETE RESTRICT,
  amount_paise bigint NOT NULL CHECK (amount_paise <> 0),
  method shiva_radium.payment_method NOT NULL,
  reference text NOT NULL DEFAULT '',
  reverses_id uuid REFERENCES shiva_radium.payments(id) ON DELETE RESTRICT,
  actor text NOT NULL,
  at timestamptz NOT NULL DEFAULT now()
);

-- 9. Audit History
CREATE TABLE IF NOT EXISTS shiva_radium.history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES shiva_radium.orders(id) ON DELETE CASCADE,
  job_id uuid REFERENCES shiva_radium.jobs(id) ON DELETE SET NULL,
  at timestamptz NOT NULL DEFAULT now(),
  actor text NOT NULL,
  action text NOT NULL,
  reason text,
  from_status shiva_radium.job_status,
  to_status shiva_radium.job_status,
  previous_workshop_id uuid REFERENCES shiva_radium.workshops(id) ON DELETE SET NULL,
  workshop_id uuid REFERENCES shiva_radium.workshops(id) ON DELETE SET NULL
);

-- 10. Notifications
CREATE TABLE IF NOT EXISTS shiva_radium.notices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient text NOT NULL, -- 'admin' or workshop UUID
  message text NOT NULL,
  href text NOT NULL,
  at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz
);

-- 11. Idempotency Guard
CREATE TABLE IF NOT EXISTS shiva_radium.idempotency_requests (
  user_id uuid NOT NULL REFERENCES shiva_radium.users(id) ON DELETE CASCADE,
  request_key text NOT NULL,
  fingerprint text NOT NULL,
  entity_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, request_key)
);

-- Indexes for fast filtering & lookups
CREATE INDEX IF NOT EXISTS idx_orders_customer ON shiva_radium.orders(customer_id);
CREATE INDEX IF NOT EXISTS idx_orders_due_date ON shiva_radium.orders(due_date);
CREATE INDEX IF NOT EXISTS idx_jobs_order ON shiva_radium.jobs(order_id);
CREATE INDEX IF NOT EXISTS idx_jobs_workshop_status ON shiva_radium.jobs(workshop_id, status);
CREATE INDEX IF NOT EXISTS idx_payments_order ON shiva_radium.payments(order_id);
CREATE INDEX IF NOT EXISTS idx_history_order ON shiva_radium.history(order_id, at DESC);
CREATE INDEX IF NOT EXISTS idx_notices_recipient ON shiva_radium.notices(recipient, at DESC);

-- ============================================================================
-- Row-Level Security (RLS)
-- ============================================================================

CREATE OR REPLACE FUNCTION shiva_radium.current_app_user()
RETURNS shiva_radium.users
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = shiva_radium, public
AS $$
  SELECT u.*
  FROM shiva_radium.users u
  WHERE u.auth_user_id = auth.uid() AND u.active = true
  LIMIT 1;
$$;

ALTER TABLE shiva_radium.settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE shiva_radium.workshops ENABLE ROW LEVEL SECURITY;
ALTER TABLE shiva_radium.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE shiva_radium.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE shiva_radium.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE shiva_radium.jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE shiva_radium.artwork ENABLE ROW LEVEL SECURITY;
ALTER TABLE shiva_radium.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE shiva_radium.history ENABLE ROW LEVEL SECURITY;
ALTER TABLE shiva_radium.notices ENABLE ROW LEVEL SECURITY;
ALTER TABLE shiva_radium.idempotency_requests ENABLE ROW LEVEL SECURITY;

-- Admin full access policies
DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'settings', 'workshops', 'users', 'customers', 'orders',
    'jobs', 'artwork', 'payments', 'history', 'notices', 'idempotency_requests'
  ]
  LOOP
    EXECUTE format(
      'DROP POLICY IF EXISTS admin_all_%I ON shiva_radium.%I;
       CREATE POLICY admin_all_%I ON shiva_radium.%I
       FOR ALL TO authenticated
       USING ((shiva_radium.current_app_user()).role = ''admin'')
       WITH CHECK ((shiva_radium.current_app_user()).role = ''admin'');',
      tbl, tbl, tbl, tbl
    );
  END LOOP;
END $$;

-- Workshop-scoped read/update policies (never exposes customer PII or pricing)
DROP POLICY IF EXISTS workshop_read_self ON shiva_radium.workshops;
CREATE POLICY workshop_read_self ON shiva_radium.workshops
  FOR SELECT TO authenticated
  USING (id = (shiva_radium.current_app_user()).workshop_id);

DROP POLICY IF EXISTS workshop_read_jobs ON shiva_radium.jobs;
CREATE POLICY workshop_read_jobs ON shiva_radium.jobs
  FOR SELECT TO authenticated
  USING (workshop_id = (shiva_radium.current_app_user()).workshop_id);

DROP POLICY IF EXISTS workshop_update_jobs ON shiva_radium.jobs;
CREATE POLICY workshop_update_jobs ON shiva_radium.jobs
  FOR UPDATE TO authenticated
  USING (workshop_id = (shiva_radium.current_app_user()).workshop_id)
  WITH CHECK (workshop_id = (shiva_radium.current_app_user()).workshop_id);

DROP POLICY IF EXISTS workshop_read_artwork ON shiva_radium.artwork;
CREATE POLICY workshop_read_artwork ON shiva_radium.artwork
  FOR SELECT TO authenticated
  USING (
    removed_at IS NULL AND EXISTS (
      SELECT 1 FROM shiva_radium.jobs j
      WHERE j.id = artwork.job_id
        AND j.workshop_id = (shiva_radium.current_app_user()).workshop_id
    )
  );

DROP POLICY IF EXISTS workshop_notices ON shiva_radium.notices;
CREATE POLICY workshop_notices ON shiva_radium.notices
  FOR ALL TO authenticated
  USING (recipient = (shiva_radium.current_app_user()).workshop_id::text)
  WITH CHECK (recipient = (shiva_radium.current_app_user()).workshop_id::text);

-- Safe Public Tracking RPC (returns only non-sensitive status & item summary)
CREATE OR REPLACE FUNCTION shiva_radium.get_public_tracking(p_token_hash text)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = shiva_radium, public
AS $$
  SELECT jsonb_build_object(
    'number', o.number,
    'createdAt', o.created_at,
    'dueDate', coalesce(o.due_date::text, ''),
    'pickedUpAt', o.picked_up_at,
    'shop', (SELECT jsonb_build_object('name', s.name, 'phone', s.phone, 'email', s.email, 'address', s.address) FROM shiva_radium.settings s WHERE s.id = 1),
    'items', coalesce((
      SELECT jsonb_agg(jsonb_build_object('product', j.product, 'quantity', j.quantity, 'status', j.status))
      FROM shiva_radium.jobs j WHERE j.order_id = o.id
    ), '[]'::jsonb)
  )
  FROM shiva_radium.orders o
  WHERE o.token_hash = p_token_hash
  LIMIT 1;
$$;

-- Grants for Supabase API roles
GRANT USAGE ON SCHEMA shiva_radium TO anon, authenticated, service_role;
GRANT ALL ON ALL TABLES IN SCHEMA shiva_radium TO service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA shiva_radium TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA shiva_radium TO authenticated;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA shiva_radium TO authenticated;
GRANT EXECUTE ON FUNCTION shiva_radium.get_public_tracking(text) TO anon, authenticated;

-- Initial seed for Shiva Radium & Digital (idempotent)
INSERT INTO shiva_radium.settings (id, name, phone, email, address, products)
VALUES (
  1,
  'Shiva Radium & Digital',
  '9860008462',
  'shivaradiumunr@gmail.com',
  'Shop No.4, Ground Floor, Bk No.855, Kestral Pride, Hiraghat, Ulhasnagar-421 003.',
  ARRAY[
    'Glosign Board',
    'Flex',
    'Vinyl',
    'Frosted Vinyl',
    'Oneway',
    'Clear Vinyl',
    'Eco Solvent Print',
    'Standy',
    'Canvas'
  ]
)
ON CONFLICT (id) DO NOTHING;
