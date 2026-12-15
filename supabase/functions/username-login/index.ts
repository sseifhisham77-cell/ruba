import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const allowedOrigins = (Deno.env.get("ALLOWED_ORIGINS") ?? "")
  .split(",")
  .map((value) => value.trim().replace(/\/$/, ""))
  .filter(Boolean);
const loginWindowMs = 15 * 60 * 1000;
const usernamePattern = /^[a-z0-9_.-]{3,32}$/;

function corsHeaders(origin: string | null): HeadersInit {
  const normalizedOrigin = origin?.replace(/\/$/, "") ?? "";
  const allowedOrigin = allowedOrigins.includes(normalizedOrigin) ? normalizedOrigin : null;
  return {
    ...(allowedOrigin ? { "Access-Control-Allow-Origin": allowedOrigin } : {}),
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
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
): Promise<number> {
  const identifierHash = await hmacHex(secret, subject);
  const windowStart = new Date(Math.floor(Date.now() / loginWindowMs) * loginWindowMs).toISOString();
  const { data, error } = await client.rpc("increment_request_rate_limit", {
    p_identifier_hash: identifierHash,
    p_window_start: windowStart,
  });
  if (error || !Number.isInteger(data)) throw new Error("rate_limit_unavailable");
  return data as number;
}

function remoteIp(req: Request): string {
  const trustedHeader = req.headers.get("cf-connecting-ip");
  if (trustedHeader) return trustedHeader.trim().slice(0, 80);
  return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim().slice(0, 80) || "unknown";
}

serve(async (req) => {
  const origin = req.headers.get("origin");
  const headers = corsHeaders(origin);

  if (!isAllowedOrigin(origin)) return jsonResponse({ error: "origin_not_allowed" }, 403, headers);
  if (req.method === "OPTIONS") return new Response("ok", { headers });
  if (req.method !== "POST") return jsonResponse({ error: "method_not_allowed" }, 405, headers);

  const contentLength = Number(req.headers.get("content-length") ?? 0);
  if (contentLength > 4_096) return jsonResponse({ error: "invalid_request" }, 400, headers);

  try {
    const rawBody = await req.text();
    if (new TextEncoder().encode(rawBody).byteLength > 4_096) {
      return jsonResponse({ error: "invalid_request" }, 400, headers);
    }
    const body = JSON.parse(rawBody);
    const username = typeof body?.username === "string" ? body.username.trim().toLowerCase() : "";
    const password = typeof body?.password === "string" ? body.password : "";
    const captchaToken = typeof body?.captcha_token === "string" ? body.captcha_token : "";
    if (!usernamePattern.test(username) || password.length < 1 || password.length > 256) {
      return jsonResponse({ error: "invalid_credentials" }, 401, headers);
    }
    if (!captchaToken || captchaToken.length > 2_048) {
      return jsonResponse({ error: "captcha_required" }, 400, headers);
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
    const rateLimitSecret = Deno.env.get("RATE_LIMIT_HMAC_SECRET") ?? "";
    if (!supabaseUrl || !serviceRoleKey || !anonKey || rateLimitSecret.length < 32) {
      return jsonResponse({ error: "service_configuration_error" }, 503, headers);
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    });
    const ip = remoteIp(req);
    const [ipHits, usernameHits] = await Promise.all([
      consumeLimit(adminClient, rateLimitSecret, `username-login:ip:${ip}`),
      consumeLimit(adminClient, rateLimitSecret, `username-login:name:${username}`),
    ]).catch(() => [null, null] as const);
    if (ipHits === null || usernameHits === null) {
      return jsonResponse({ error: "rate_limit_unavailable" }, 503, headers);
    }
    if (ipHits > 20 || usernameHits > 5) {
      return jsonResponse({ error: "rate_limit_exceeded" }, 429, headers);
    }

    const { data: profile, error: profileError } = await adminClient
      .from("client_profiles")
      .select("email")
      .eq("username", username)
      .maybeSingle();
    if (profileError) {
      return jsonResponse({ error: "service_unavailable" }, 503, headers);
    }

    const authClient = createClient(supabaseUrl, anonKey, {
      auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    });
    const { data, error } = await authClient.auth.signInWithPassword({
      // Always call Auth with the CAPTCHA token, including unknown usernames, to avoid
      // making this endpoint a CAPTCHA-free username enumeration oracle.
      email: profile?.email ?? "unknown-user@example.invalid",
      password,
      options: { captchaToken },
    });
    if (error || !profile?.email || !data.session || !data.user) {
      return jsonResponse({ error: "invalid_credentials" }, 401, headers);
    }

    return jsonResponse({ session: data.session, user: data.user }, 200, headers);
  } catch (error) {
    if (error instanceof Error && error.message === "rate_limit_unavailable") {
      return jsonResponse({ error: "rate_limit_unavailable" }, 503, headers);
    }
    return jsonResponse({ error: "invalid_request" }, 400, headers);
  }
});
