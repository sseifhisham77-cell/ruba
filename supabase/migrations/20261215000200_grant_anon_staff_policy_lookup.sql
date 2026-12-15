-- Allow anonymous project reads to evaluate RLS policies that reference staff_allowlist.
-- Do not grant this privilege unless RLS and the own-email SELECT policy remain active.
BEGIN;

DO $guard$
DECLARE
    v_rls_enabled boolean;
    v_own_email_policy_exists boolean;
BEGIN
    SELECT c.relrowsecurity
      INTO v_rls_enabled
      FROM pg_class AS c
      JOIN pg_namespace AS n ON n.oid = c.relnamespace
     WHERE n.nspname = 'public'
       AND c.relname = 'staff_allowlist';

    IF v_rls_enabled IS DISTINCT FROM true THEN
        RAISE EXCEPTION 'Refusing to grant anon access: RLS is not enabled on public.staff_allowlist';
    END IF;

    SELECT EXISTS (
        SELECT 1
          FROM pg_policies AS p
         WHERE p.schemaname = 'public'
           AND p.tablename = 'staff_allowlist'
           AND p.policyname = 'Users can view own staff data'
           AND p.cmd = 'SELECT'
           AND p.roles @> ARRAY['public']::name[]
           AND p.qual = '((auth.jwt() ->> ''email''::text) = email)'
    ) INTO v_own_email_policy_exists;

    IF NOT v_own_email_policy_exists THEN
        RAISE EXCEPTION 'Refusing to grant anon access: the expected own-email SELECT policy is missing or changed';
    END IF;
END;
$guard$;

GRANT SELECT ON TABLE public.staff_allowlist TO anon;

COMMIT;