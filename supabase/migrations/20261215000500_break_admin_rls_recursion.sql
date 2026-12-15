-- Break policy recursion by checking allowlist membership in a narrowly scoped
-- SECURITY DEFINER helper owned by the database migration role.
BEGIN;

DO $guard$
DECLARE
    v_rls_enabled boolean;
    v_table_name text;
BEGIN
    FOREACH v_table_name IN ARRAY ARRAY[
        'client_profiles',
        'staff_allowlist',
        'appointment_requests',
        'project_access',
        'projects'
    ]
    LOOP
        SELECT c.relrowsecurity
          INTO v_rls_enabled
          FROM pg_class AS c
          JOIN pg_namespace AS n ON n.oid = c.relnamespace
         WHERE n.nspname = 'public'
           AND c.relname = v_table_name;

        IF v_rls_enabled IS DISTINCT FROM true THEN
            RAISE EXCEPTION 'Refusing to install admin policies: RLS is not enabled on public.%', v_table_name;
        END IF;
    END LOOP;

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
        RAISE EXCEPTION 'Refusing to install admin policies: expected own-email staff SELECT policy is missing or changed';
    END IF;
END;
$guard$;

CREATE OR REPLACE FUNCTION public.is_allowlisted_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $function$
    SELECT EXISTS (
        SELECT 1
          FROM public.staff_allowlist AS staff
         WHERE lower(staff.email) = lower(auth.jwt() ->> 'email')
           AND staff.role = 'admin'
    );
$function$;

REVOKE ALL ON FUNCTION public.is_allowlisted_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_allowlisted_admin() TO authenticated;

DROP POLICY IF EXISTS "Admins can view client profiles" ON public.client_profiles;
CREATE POLICY "Admins can view client profiles"
    ON public.client_profiles
    FOR SELECT
    TO authenticated
    USING (
        role = 'client'
        AND (SELECT public.is_allowlisted_admin())
    );

DROP POLICY IF EXISTS "Admins can view all appointment requests" ON public.appointment_requests;
CREATE POLICY "Admins can view all appointment requests"
    ON public.appointment_requests
    FOR SELECT
    TO authenticated
    USING ((SELECT public.is_allowlisted_admin()));

DROP POLICY IF EXISTS "Admins can view all project access" ON public.project_access;
CREATE POLICY "Admins can view all project access"
    ON public.project_access
    FOR SELECT
    TO authenticated
    USING ((SELECT public.is_allowlisted_admin()));

DROP POLICY IF EXISTS "Admins can view all projects" ON public.projects;
CREATE POLICY "Admins can view all projects"
    ON public.projects
    FOR SELECT
    TO authenticated
    USING ((SELECT public.is_allowlisted_admin()));

GRANT SELECT ON TABLE public.client_profiles TO authenticated;
GRANT SELECT ON TABLE public.appointment_requests TO authenticated;
GRANT SELECT ON TABLE public.project_access TO authenticated;
GRANT SELECT ON TABLE public.projects TO authenticated;
GRANT SELECT ON TABLE public.staff_allowlist TO authenticated;

COMMIT;
