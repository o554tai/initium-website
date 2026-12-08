-- Run this in the Supabase SQL Editor (https://supabase.com/dashboard/project/mgxmextzwijlzcuatpxn/sql)
-- Then restart the Render backend so it picks up the new table.

CREATE TABLE IF NOT EXISTS public.submissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text,
  mobile text,
  email text,
  enquiry_type text,
  district text,
  message text,
  project text,
  source text,
  timestamp timestamptz DEFAULT now(),
  created_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_submissions_email ON public.submissions(email);
CREATE INDEX IF NOT EXISTS idx_submissions_project ON public.submissions(project);
CREATE INDEX IF NOT EXISTS idx_submissions_timestamp ON public.submissions(timestamp DESC);

-- Row Level Security: service key bypasses RLS, but keep locked down for anon.
ALTER TABLE public.submissions ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'submissions' AND policyname = 'Disable anonymous reads'
  ) THEN
    CREATE POLICY "Disable anonymous reads" ON public.submissions
      FOR SELECT USING (false);
  END IF;
END
$$;
