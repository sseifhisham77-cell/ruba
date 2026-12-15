-- Let allowlisted admins read client profile fields used by the admin dashboard.
-- The staff_allowlist RLS policy still limits each lookup to the signed-in user's email.
BEGIN;

DO $guard$
DECLARE
    v_profiles_rls_enabled boolean;
    v_staff_rls_enabled boolean;
BEGIN
    SELECT c.relrowsecurity
      INTO v_profiles_rls_enabled
      FROM pg_class AS c
      JOIN pg_namespace AS n ON n.oid = c.relnamespace
     WHERE n.nspname = 'public'
       AND c.relname = 'client_profiles';

    SELECT c.relrowsecurity
      INTO v_staff_rls_enabled
      FROM pg_class AS c
      JOIN pg_namespace AS n ON n.oid = c.relnamespace
     WHERE n.nspname = 'public'
       AND c.relname = 'staff_allowlist';

    IF v_profiles_rls_enabled IS DISTINCT FROM true THEN
        RAISE EXCEPTION 'Refusing to add admin profile access: RLS is not enabled on public.client_profiles';
    END IF;

    IF v_staff_rls_enabled IS DISTINCT FROM true THEN
        RAISE EXCEPTION 'Refusing to add admin profile access: RLS is not enabled on public.staff_allowlist';
    END IF;

    IF NOT EXISTS (
        SELECT 1
          FROM pg_policies AS p
         WHERE p.schemaname = 'public'
           AND p.tablename = 'staff_allowlist'
           AND p.policyname = 'Users can view own staff data'
           AND p.cmd = 'SELECT'
           AND p.roles @> ARRAY['public']::name[]
           AND p.qual = '((auth.jwt() ->> ''email''::text) = email)'
    ) THEN
        RAISE EXCEPTION 'Refusing to add admin profile access: expected own-email staff_allowlist SELECT policy is missing or changed';
    END IF;
END;
$guard$;

DROP POLICY IF EXISTS "Admins can view client profiles" ON public.client_profiles;
CREATE POLICY "Admins can view client profiles"
    ON public.client_profiles
    FOR SELECT
    TO authenticated
    USING (
        EXISTS (
            SELECT 1
              FROM public.staff_allowlist AS staff
             WHERE staff.email = (SELECT auth.jwt() ->> 'email')
               AND staff.role = 'admin'
        )
    );

GRANT SELECT ON TABLE public.client_profiles TO authenticated;
GRANT SELECT ON TABLE public.staff_allowlist TO authenticated;

COMMIT;
