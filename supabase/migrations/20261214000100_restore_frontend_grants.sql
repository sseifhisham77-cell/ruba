-- Restore only the API privileges required by the current frontend.
-- Row-level security remains the boundary for every granted table.
BEGIN;

GRANT USAGE ON SCHEMA public TO anon, authenticated;

-- The existing RLS policies allow public reads only for published projects.
GRANT SELECT ON TABLE public.projects TO anon, authenticated;
GRANT UPDATE ON TABLE public.projects TO authenticated;

-- Milestones must follow visibility of their parent project or the user's own access.
DROP POLICY IF EXISTS "Milestones are viewable by everyone." ON public.project_milestones;
DROP POLICY IF EXISTS "Public milestones for visible projects" ON public.project_milestones;
DROP POLICY IF EXISTS "Authenticated milestones for visible projects" ON public.project_milestones;
CREATE POLICY "Public milestones for visible projects"
    ON public.project_milestones
    FOR SELECT
    TO anon
    USING (
        EXISTS (
            SELECT 1
            FROM public.projects AS p
            WHERE p.id = project_milestones.project_id
        )
    );
CREATE POLICY "Authenticated milestones for visible projects"
    ON public.project_milestones
    FOR SELECT
    TO authenticated
    USING (
        EXISTS (
            SELECT 1
            FROM public.projects AS p
            WHERE p.id = project_milestones.project_id
        )
        OR EXISTS (
            SELECT 1
            FROM public.project_access AS a
            WHERE a.project_id = project_milestones.project_id
              AND a.user_id = (SELECT auth.uid())
        )
    );
GRANT SELECT ON TABLE public.project_milestones TO anon, authenticated;

-- Account pages read only rows already constrained by their existing own-row policies.
GRANT SELECT ON TABLE public.project_access TO authenticated;
GRANT SELECT ON TABLE public.client_profiles TO authenticated;
GRANT SELECT ON TABLE public.appointment_requests TO authenticated;

-- Existing staff allowlist policy exposes only the signed-in user's own email row;
-- policy expressions for project/profile administration also need this table privilege.
GRANT SELECT ON TABLE public.staff_allowlist TO authenticated;

-- Do not allow browser users to promote themselves by editing their own profile role.
REVOKE UPDATE (role) ON TABLE public.client_profiles FROM anon, authenticated;

COMMIT;
