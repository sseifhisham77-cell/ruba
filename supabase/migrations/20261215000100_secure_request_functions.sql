-- Support the request form API with server-side validation, rate limits, and idempotency.
BEGIN;

ALTER TABLE public.appointment_requests
    ADD COLUMN IF NOT EXISTS request_type text,
    ADD COLUMN IF NOT EXISTS message text,
    ADD COLUMN IF NOT EXISTS idempotency_key uuid;

CREATE INDEX IF NOT EXISTS appointment_requests_request_type_created_at_idx
    ON public.appointment_requests (request_type, created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS appointment_requests_idempotency_key_uidx
    ON public.appointment_requests (idempotency_key)
    WHERE idempotency_key IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.request_rate_limits (
    identifier_hash text NOT NULL,
    window_start timestamptz NOT NULL,
    hit_count integer NOT NULL DEFAULT 0 CHECK (hit_count >= 0),
    PRIMARY KEY (identifier_hash, window_start)
);

ALTER TABLE public.request_rate_limits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.request_rate_limits FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.request_rate_limits TO service_role;

CREATE OR REPLACE FUNCTION public.increment_request_rate_limit(
    p_identifier_hash text,
    p_window_start timestamptz
)
RETURNS integer
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $function$
DECLARE
    v_hit_count integer;
BEGIN
    INSERT INTO public.request_rate_limits (identifier_hash, window_start, hit_count)
    VALUES (p_identifier_hash, p_window_start, 1)
    ON CONFLICT (identifier_hash, window_start)
    DO UPDATE SET hit_count = public.request_rate_limits.hit_count + 1
    RETURNING hit_count INTO v_hit_count;

    IF v_hit_count = 1 THEN
        DELETE FROM public.request_rate_limits
        WHERE window_start < now() - interval '48 hours';
    END IF;

    RETURN v_hit_count;
END;
$function$;

REVOKE ALL ON FUNCTION public.increment_request_rate_limit(text, timestamptz)
    FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.increment_request_rate_limit(text, timestamptz)
    TO service_role;

COMMIT;
