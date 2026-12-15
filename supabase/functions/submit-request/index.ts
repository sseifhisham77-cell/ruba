import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const allowedOrigins = (Deno.env.get("ALLOWED_ORIGINS") ?? "")
  .split(",")
  .map((value) => value.trim().replace(/\/$/, ""))
  .filter(Boolean);
const maxBodyBytes = 16_000;
const phoneLimit = 8;
const phoneWindowMs = 60 * 60 * 1000;
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function corsHeaders(origin: string | null): HeadersInit {
  const normalizedOrigin = origin?.replace(/\/$/, "") ?? "";
  const allowedOrigin = allowedOrigins.includes(normalizedOrigin) ? normalizedOrigin : null;
  return {
    ...(allowedOrigin ? { "Access-Control-Allow-Origin": allowedOrigin } : {}),
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-request-id",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Max-Age": "86400",
    "Cache-Control": "no-store",
    "Vary": "Origin",
  };
}

function jsonResponse(body: Record<string, unknown>, status: number, headers: HeadersInit) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...headers, "Content-Type": "application/json; charset=utf-8" },
  });
}

function isAllowedOrigin(origin: string | null): boolean {
  if (!origin || !allowedOrigins.length) return false;
  return allowedOrigins.includes(origin.replace(/\/$/, ""));
}

async function hmacHex(secret: string, value: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value));
  return Array.from(new Uint8Array(signature), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function consumeLimit(
  client: ReturnType<typeof createClient>,
  secret: string,
  subject: string,
  windowMs: number,
): Promise<number> {
  const bucket = await hmacHex(secret, subject);
  const windowStart = new Date(Math.floor(Date.now() / windowMs) * windowMs).toISOString();
  const { data, error } = await client.rpc("increment_request_rate_limit", {
    p_identifier_hash: bucket,
    p_window_start: windowStart,
  });
  if (error || !Number.isInteger(data)) throw new Error("rate_limit_unavailable");
  return data as number;
}

async function verifyTurnstile(token: string, secret: string, expectedHostname: string | null, remoteIp: string | null) {
  const body = new FormData();
  body.set("secret", secret);
  body.set("response", token);
  if (remoteIp) body.set("remoteip", remoteIp);

  const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST",
    body,
    signal: AbortSignal.timeout(5_000),
  });
  if (!response.ok) return false;
  const result = await response.json().catch(() => null);
  return result?.success === true &&
    (!expectedHostname || result.hostname === expectedHostname);
}

serve(async (req) => {
  const origin = req.headers.get("origin");
  const headers = corsHeaders(origin);

  if (!isAllowedOrigin(origin)) return jsonResponse({ error: "origin_not_allowed" }, 403, headers);
  if (req.method === "OPTIONS") return new Response("ok", { headers });
  if (req.method !== "POST") return jsonResponse({ error: "method_not_allowed" }, 405, headers);

  const contentLength = Number(req.headers.get("content-length") ?? 0);
  if (contentLength > maxBodyBytes) return jsonResponse({ error: "payload_too_large" }, 413, headers);

  try {
    const rawBody = await req.text();
    if (new TextEncoder().encode(rawBody).byteLength > maxBodyBytes) {
      return jsonResponse({ error: "payload_too_large" }, 413, headers);
    }

    const body = JSON.parse(rawBody);
    const type = typeof body?.type === "string" ? body.type : "";
    const name = typeof body?.name === "string" ? body.name.trim() : "";
    const phone = typeof body?.phone === "string" ? body.phone.trim() : "";
    const normalizedPhone = phone.replace(/\D/g, "");
    const appointmentType = typeof body?.appointment_type === "string" ? body.appointment_type : "";
    const preferredAt = typeof body?.preferred_at === "string" ? body.preferred_at : "";
    const project = typeof body?.project === "string" ? body.project : null;
    const message = typeof body?.message === "string" ? body.message.trim() : "";
    const captchaToken = typeof body?.captcha_token === "string" ? body.captcha_token : "";
    const requestId = req.headers.get("x-request-id") ?? "";

    if (typeof body?.website === "string" && body.website.trim()) {
      return jsonResponse({ error: "invalid_request" }, 400, headers);
    }
    if (!new Set(["contact", "appointment", "support"]).has(type)) {
      return jsonResponse({ error: "invalid_request" }, 400, headers);
    }
    if (name.length < 2 || name.length > 120 || normalizedPhone.length < 7 || normalizedPhone.length > 15) {
      return jsonResponse({ error: "invalid_request" }, 400, headers);
    }
    if (phone.length > 32 || !/^[+\d()\s.-]+$/.test(phone)) {
      return jsonResponse({ error: "invalid_request" }, 400, headers);
    }
    if (project !== null && !uuidPattern.test(project)) {
      return jsonResponse({ error: "invalid_request" }, 400, headers);
    }
    if (type === "appointment") {
      if (!new Set(["consultation", "site_visit", "follow_up"]).has(appointmentType)) {
        return jsonResponse({ error: "invalid_request" }, 400, headers);
      }
      const preferredTime = Date.parse(preferredAt);
      if (!Number.isFinite(preferredTime) || preferredTime < Date.now() - 5 * 60 * 1000) {
        return jsonResponse({ error: "invalid_request" }, 400, headers);
      }
    }
    if (type === "support" && (message.length < 2 || message.length > 4_000)) {
      return jsonResponse({ error: "invalid_request" }, 400, headers);
    }
    if (type === "contact" && message.length > 4_000) {
      return jsonResponse({ error: "invalid_request" }, 400, headers);
    }
    if (!uuidPattern.test(requestId)) return jsonResponse({ error: "invalid_request" }, 400, headers);
    if (!captchaToken || captchaToken.length > 2_048) {
      return jsonResponse({ error: "captcha_required" }, 400, headers);
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    const turnstileSecret = Deno.env.get("TURNSTILE_SECRET_KEY") ?? "";
    const rateLimitSecret = Deno.env.get("RATE_LIMIT_HMAC_SECRET") ?? "";
    if (!supabaseUrl || !serviceRoleKey || !turnstileSecret || rateLimitSecret.length < 32) {
      return jsonResponse({ error: "service_configuration_error" }, 503, headers);
    }

    const serviceClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    });

    const remoteIp = req.headers.get("cf-connecting-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;
    const expectedHostname = origin ? new URL(origin).hostname : null;
    const captchaOk = await verifyTurnstile(captchaToken, turnstileSecret, expectedHostname, remoteIp)
      .catch(() => false);
    if (!captchaOk) return jsonResponse({ error: "captcha_invalid" }, 400, headers);

    const { data: existing, error: existingError } = await serviceClient
      .from("appointment_requests")
      .select("id")
      .eq("idempotency_key", requestId)
      .maybeSingle();
    if (existingError) return jsonResponse({ error: "request_check_failed" }, 503, headers);
    if (existing) return jsonResponse({ success: true, duplicate: true }, 200, headers);

    const hits = await consumeLimit(serviceClient, rateLimitSecret, `phone:${normalizedPhone}`, phoneWindowMs)
      .catch(() => null);
    if (hits === null) return jsonResponse({ error: "rate_limit_unavailable" }, 503, headers);
    if (hits > phoneLimit) return jsonResponse({ error: "rate_limit_exceeded" }, 429, headers);

    let userId: string | null = null;
    const authorization = req.headers.get("authorization");
    if (authorization) {
      const accessToken = authorization.replace(/^Bearer\s+/i, "");
      const { data, error } = await serviceClient.auth.getUser(accessToken);
      if (error || !data.user) return jsonResponse({ error: "invalid_session" }, 401, headers);
      userId = data.user.id;
    }

    const record = {
      user_id: userId,
      request_type: type,
      name,
      phone,
      appointment_type: type === "appointment" ? appointmentType : null,
      preferred_at: type === "appointment" ? new Date(preferredAt).toISOString() : null,
      project_interest: project,
      message: message || null,
      idempotency_key: requestId,
      status: "new",
    };
    const { error: insertError } = await serviceClient.from("appointment_requests").insert(record);
    if (insertError?.code === "23505") return jsonResponse({ success: true, duplicate: true }, 200, headers);
    if (insertError) {
      console.error("submit-request insert failed", { requestId, code: insertError.code });
      return jsonResponse({ error: "request_save_failed" }, 503, headers);
    }

    return jsonResponse({ success: true }, 200, headers);
  } catch {
    return jsonResponse({ error: "invalid_request" }, 400, headers);
  }
});
