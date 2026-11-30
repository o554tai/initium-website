-- INITIUM Ops Leads Schema
-- Run this in Supabase SQL Editor for the project used by the CRM.
-- This table stores leads from Meta Lead Ads and other sources.

CREATE TABLE IF NOT EXISTS ops_leads (
    id UUID PRIMARY KEY,
    client_name TEXT,
    contact TEXT,
    email TEXT,
    source TEXT,
    enquiry_type TEXT,
    status TEXT DEFAULT 'new',
    budget TEXT,
    area TEXT,
    project_name TEXT,
    property_address TEXT,
    agent_name TEXT,
    notes TEXT,
    created_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ
);

-- Indexes for common lookups
CREATE INDEX IF NOT EXISTS idx_ops_leads_status ON ops_leads(status);
CREATE INDEX IF NOT EXISTS idx_ops_leads_source ON ops_leads(source);
CREATE INDEX IF NOT EXISTS idx_ops_leads_created_at ON ops_leads(created_at DESC);

-- Enable RLS (manage access via backend API key auth)
ALTER TABLE ops_leads ENABLE ROW LEVEL SECURITY;