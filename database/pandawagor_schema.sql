-- ============================================================================
-- PandawaGor — Sistem Informasi Reservasi Lapangan Badminton
-- PostgreSQL Complete Schema, Constraints, Indexes, RLS Policies & Seed Data
-- ============================================================================

-- 1. PROFILES
CREATE TABLE IF NOT EXISTS profiles (
  id SERIAL PRIMARY KEY,
  uid TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT,
  full_name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  avatar_url TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL DEFAULT 'customer' CHECK (role IN ('customer', 'admin')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_profiles_role ON profiles(role);
CREATE INDEX IF NOT EXISTS idx_profiles_email ON profiles(email);

-- 2. COURTS (3 Lapangan Awal)
CREATE TABLE IF NOT EXISTS courts (
  id SERIAL PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  floor_type TEXT NOT NULL,
  hourly_rate INTEGER NOT NULL CHECK (hourly_rate > 0),
  description TEXT NOT NULL,
  image_url TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_courts_active_sort ON courts(is_active, sort_order);

-- 3. OPERATING HOURS
CREATE TABLE IF NOT EXISTS operating_hours (
  id SERIAL PRIMARY KEY,
  day_of_week INTEGER NOT NULL UNIQUE CHECK (day_of_week BETWEEN 0 AND 6),
  day_name TEXT NOT NULL,
  open_hour INTEGER NOT NULL DEFAULT 7 CHECK (open_hour BETWEEN 0 AND 23),
  close_hour INTEGER NOT NULL DEFAULT 23 CHECK (close_hour BETWEEN 1 AND 24 AND close_hour > open_hour),
  is_closed BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. COURT CLOSURES
CREATE TABLE IF NOT EXISTS court_closures (
  id SERIAL PRIMARY KEY,
  court_id INTEGER REFERENCES courts(id) ON DELETE CASCADE,
  closure_date TEXT NOT NULL,
  start_hour INTEGER CHECK (start_hour IS NULL OR (start_hour BETWEEN 0 AND 23)),
  end_hour INTEGER CHECK (end_hour IS NULL OR (end_hour BETWEEN 1 AND 24)),
  reason TEXT NOT NULL,
  created_by INTEGER REFERENCES profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_court_closures_date ON court_closures(closure_date, court_id);

-- 5. RESERVATIONS
CREATE TABLE IF NOT EXISTS reservations (
  id SERIAL PRIMARY KEY,
  booking_code TEXT NOT NULL UNIQUE,
  user_id INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  court_id INTEGER NOT NULL REFERENCES courts(id) ON DELETE RESTRICT,
  sub_court TEXT NOT NULL DEFAULT 'A' CHECK (sub_court IN ('A', 'B', 'C')),
  reservation_date TEXT NOT NULL,
  start_hour INTEGER NOT NULL CHECK (start_hour BETWEEN 0 AND 23),
  duration_hours INTEGER NOT NULL CHECK (duration_hours BETWEEN 1 AND 8),
  end_hour INTEGER NOT NULL CHECK (end_hour = start_hour + duration_hours AND end_hour <= 24),
  hourly_rate_snapshot INTEGER NOT NULL CHECK (hourly_rate_snapshot > 0),
  total_price INTEGER NOT NULL CHECK (total_price = hourly_rate_snapshot * duration_hours),
  status TEXT NOT NULL DEFAULT 'pending_payment' CHECK (
    status IN ('pending_payment', 'waiting_verification', 'confirmed', 'cancelled', 'expired', 'rejected')
  ),
  notes TEXT NOT NULL DEFAULT '',
  cancel_reason TEXT NOT NULL DEFAULT '',
  payment_deadline TIMESTAMPTZ NOT NULL,
  confirmed_at TIMESTAMPTZ,
  cancelled_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_reservations_court_date_status ON reservations(court_id, sub_court, reservation_date, status);
CREATE INDEX IF NOT EXISTS idx_reservations_user_created ON reservations(user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_reservations_status_deadline ON reservations(status, payment_deadline);

-- 6. PAYMENTS
CREATE TABLE IF NOT EXISTS payments (
  id SERIAL PRIMARY KEY,
  reservation_id INTEGER NOT NULL UNIQUE REFERENCES reservations(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  amount INTEGER NOT NULL CHECK (amount > 0),
  bank_name TEXT NOT NULL,
  sender_name TEXT NOT NULL,
  sender_account TEXT NOT NULL DEFAULT '',
  transfer_date TEXT NOT NULL,
  proof_file_name TEXT NOT NULL,
  proof_mime_type TEXT NOT NULL,
  proof_base64 TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'verified', 'rejected')),
  admin_note TEXT NOT NULL DEFAULT '',
  verified_by INTEGER REFERENCES profiles(id) ON DELETE SET NULL,
  verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_payments_status ON payments(status);
CREATE INDEX IF NOT EXISTS idx_payments_user ON payments(user_id);

-- 7. SETTINGS
CREATE TABLE IF NOT EXISTS settings (
  id SERIAL PRIMARY KEY,
  key TEXT NOT NULL UNIQUE,
  value TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- ROW LEVEL SECURITY (RLS) POLICIES (Untuk PostgreSQL / Supabase compatible)
-- ============================================================================
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE courts ENABLE ROW LEVEL SECURITY;
ALTER TABLE operating_hours ENABLE ROW LEVEL SECURITY;
ALTER TABLE court_closures ENABLE ROW LEVEL SECURITY;
ALTER TABLE reservations ENABLE ROW LEVEL SECURITY;
ALTER TABLE payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE settings ENABLE ROW LEVEL SECURITY;

-- Public read access for courts & operating_hours & closures
CREATE POLICY courts_public_read ON courts FOR SELECT USING (TRUE);
CREATE POLICY operating_hours_public_read ON operating_hours FOR SELECT USING (TRUE);
CREATE POLICY closures_public_read ON court_closures FOR SELECT USING (TRUE);

-- Profiles: user reads/updates own profile; admin manages all
CREATE POLICY profiles_self_select ON profiles FOR SELECT
  USING (uid = current_setting('app.current_uid', TRUE) OR current_setting('app.current_role', TRUE) = 'admin');
CREATE POLICY profiles_self_update ON profiles FOR UPDATE
  USING (uid = current_setting('app.current_uid', TRUE) OR current_setting('app.current_role', TRUE) = 'admin');

-- Reservations: customer sees/creates own; admin sees/manages all
CREATE POLICY reservations_owner_or_admin ON reservations FOR ALL
  USING (
    user_id = NULLIF(current_setting('app.current_user_id', TRUE), '')::INTEGER
    OR current_setting('app.current_role', TRUE) = 'admin'
  );

-- Payments: customer sees/creates own; admin sees/verifies all
CREATE POLICY payments_owner_or_admin ON payments FOR ALL
  USING (
    user_id = NULLIF(current_setting('app.current_user_id', TRUE), '')::INTEGER
    OR current_setting('app.current_role', TRUE) = 'admin'
  );

-- Settings: admin write, public non-secret read
CREATE POLICY settings_admin_manage ON settings FOR ALL
  USING (current_setting('app.current_role', TRUE) = 'admin');

-- ============================================================================
-- INITIAL SEED DATA
-- ============================================================================
INSERT INTO operating_hours (day_of_week, day_name, open_hour, close_hour, is_closed) VALUES
  (0, 'Minggu', 7, 23, FALSE),
  (1, 'Senin', 7, 23, FALSE),
  (2, 'Selasa', 7, 23, FALSE),
  (3, 'Rabu', 7, 23, FALSE),
  (4, 'Kamis', 7, 23, FALSE),
  (5, 'Jumat', 7, 23, FALSE),
  (6, 'Sabtu', 7, 23, FALSE)
ON CONFLICT (day_of_week) DO NOTHING;
