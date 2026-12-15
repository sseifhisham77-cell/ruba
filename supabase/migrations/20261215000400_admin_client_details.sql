-- Give allowlisted admins read-only access to client-linked requests and projects.
-- This supports the client detail dialog and the existing project manager.
BEGIN;

DO $guard$
DECLARE
    v_rls_enabled boolean;
    v_table_name text;
BEGIN
    FOREACH v_table_name IN ARRAY ARRAY['appointment_requests', 'project_access', 'projects', 'staff_allowlist']
    LOOP
        SELECT c.relrowsecurity
          INTO v_rls_enabled
          FROM pg_class AS c
          JOIN pg_namespace AS n ON n.oid = c.relnamespace
         WHERE n.nspname = 'public'
           AND c.relname = v_table_name;

        IF v_rls_enabled IS DISTINCT FROM true THEN
            RAISE EXCEPTION 'Refusing to add admin read access: RLS is not enabled on public.%', v_table_name;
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
        RAISE EXCEPTION 'Refusing to add admin read access: expected own-email staff_allowlist SELECT policy is missing or changed';
    END IF;
END;
$guard$;

-- Limit the customer list policy to client accounts, not admin or agent profiles.
DROP POLICY IF EXISTS "Admins can view client profiles" ON public.client_profiles;
CREATE POLICY "Admins can view client profiles"
    ON public.client_profiles
    FOR SELECT
    TO authenticated
    USING (
        role = 'client'
        AND EXISTS (
            SELECT 1
              FROM public.staff_allowlist AS staff
             WHERE staff.email = (SELECT auth.jwt() ->> 'email')
               AND staff.role = 'admin'
        )
    );

DROP POLICY IF EXISTS "Admins can view all appointment requests" ON public.appointment_requests;
CREATE POLICY "Admins can view all appointment requests"
    ON public.appointment_requests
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

DROP POLICY IF EXISTS "Admins can view all project access" ON public.project_access;
CREATE POLICY "Admins can view all project access"
    ON public.project_access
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

DROP POLICY IF EXISTS "Admins can view all projects" ON public.projects;
CREATE POLICY "Admins can view all projects"
    ON public.projects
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

GRANT SELECT ON TABLE public.appointment_requests TO authenticated;
GRANT SELECT ON TABLE public.project_access TO authenticated;
GRANT SELECT ON TABLE public.projects TO authenticated;
GRANT SELECT ON TABLE public.client_profiles TO authenticated;
GRANT SELECT ON TABLE public.staff_allowlist TO authenticated;

COMMIT;
