-- INITIUM Landed Segment Schema
-- Project: mgxmextzwijlzcuatpxn (INITIUM CRM, Supabase)
-- Run this in Supabase → SQL Editor → New query → Run.
-- Idempotent: safe to re-run (ADD COLUMN IF NOT EXISTS).

-- ── Landed pipeline + attributes ──────────────────────────────
ALTER TABLE ops_leads ADD COLUMN IF NOT EXISTS landed_stage       TEXT DEFAULT 'prospect';
ALTER TABLE ops_leads ADD COLUMN IF NOT EXISTS property_type      TEXT;  -- terrace / semi_d / detached / gcb / land
ALTER TABLE ops_leads ADD COLUMN IF NOT EXISTS land_size_sqft     NUMERIC;
ALTER TABLE ops_leads ADD COLUMN IF NOT EXISTS tenure             TEXT;  -- freehold / 999 / 99
ALTER TABLE ops_leads ADD COLUMN IF NOT EXISTS district           TEXT;  -- D19 / D15 / D20
ALTER TABLE ops_leads ADD COLUMN IF NOT EXISTS enclave            TEXT;
ALTER TABLE ops_leads ADD COLUMN IF NOT EXISTS seller_profile     TEXT;  -- rightsizer / probate / relocation / investor / developer
ALTER TABLE ops_leads ADD COLUMN IF NOT EXISTS rebuild_potential  TEXT;  -- rebuild / aanda / end_buyer
ALTER TABLE ops_leads ADD COLUMN IF NOT EXISTS land_psf_estimate  NUMERIC;
ALTER TABLE ops_leads ADD COLUMN IF NOT EXISTS source_channel     TEXT;  -- book / prospector / door_knock / referral / circle
ALTER TABLE ops_leads ADD COLUMN IF NOT EXISTS referral_partner   TEXT;
ALTER TABLE ops_leads ADD COLUMN IF NOT EXISTS next_action        TEXT;
ALTER TABLE ops_leads ADD COLUMN IF NOT EXISTS next_action_date   TIMESTAMPTZ;
ALTER TABLE ops_leads ADD COLUMN IF NOT EXISTS co_broke_agent     TEXT;
ALTER TABLE ops_leads ADD COLUMN IF NOT EXISTS co_broke_split     TEXT;  -- e.g. "50/50"

-- ── Indexes ───────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_ops_leads_landed_stage ON ops_leads(landed_stage);
CREATE INDEX IF NOT EXISTS idx_ops_leads_district      ON ops_leads(district);
CREATE INDEX IF NOT EXISTS idx_ops_leads_next_action   ON ops_leads(next_action_date);
