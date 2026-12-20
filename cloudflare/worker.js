const ALLOWED_ORIGINS = new Set([
  "https://ludmilaharitonova721-commits.github.io",
  "https://lina1209.github.io",
  "https://mybook-universe-preview.onrender.com",
  "https://mybook-universe-release-preview-v2.onrender.com",
  "https://mybook-universe-studio-preview.onrender.com",
]);
const PREVIEW_ORIGINS = new Set([
  "https://mybook-universe-preview.onrender.com",
  "https://mybook-universe-release-preview-v2.onrender.com",
  "https://mybook-universe-studio-preview.onrender.com",
]);
const MAX_BODY = 900_000;
const SESSION_TTL_SECONDS = 8 * 60 * 60;

const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers },
  });

function corsHeaders(request) {
  const origin = request.headers.get("Origin");
  if (!ALLOWED_ORIGINS.has(origin)) return {};
  return {
    "access-control-allow-origin": origin,
    "access-control-allow-methods": "GET, POST, PATCH, DELETE, OPTIONS",
    "access-control-allow-headers": "Content-Type, Authorization",
    "access-control-max-age": "86400",
    "vary": "Origin",
  };
}

function base64url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}
const encodeText = (value) => base64url(new TextEncoder().encode(value));
const decodeText = (value) => new TextDecoder().decode(Uint8Array.from(atob(value.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0)));

async function sign(value, secret) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
  return base64url(new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value))));
}
async function issueToken(secret) {
  const payload = encodeText(JSON.stringify({ sub: "owner", exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS }));
  const signature = await sign(payload, secret);
  return payload + "." + signature;
}
async function verifyToken(token, secret) {
  if (!token || !secret) return false;
  const parts = token.split(".");
  if (parts.length !== 2) return false;
  const expected = await sign(parts[0], secret);
  if (expected !== parts[1]) return false;
  try {
    const payload = JSON.parse(decodeText(parts[0]));
    return payload.sub === "owner" && Number(payload.exp) > Math.floor(Date.now() / 1000);
  } catch { return false; }
}
function safeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
function getBearer(request) {
  const value = request.headers.get("Authorization") || "";
  return value.startsWith("Bearer ") ? value.slice(7) : "";
}
async function readJson(request) {
  const length = Number(request.headers.get("content-length") || 0);
  if (length > MAX_BODY) throw new Error("BODY_TOO_LARGE");
  const text = await request.text();
  if (new TextEncoder().encode(text).length > MAX_BODY) throw new Error("BODY_TOO_LARGE");
  try { return JSON.parse(text); } catch { throw new Error("INVALID_JSON"); }
}
function cleanString(value, max, fallback = "") {
  if (typeof value !== "string") return fallback;
  return value.trim().slice(0, max);
}
function normalizeStatus(value) {
  return ["draft", "pending", "published"].includes(value) ? value : null;
}
function toApi(row) {
  return {
    id: row.id, title: row.title, excerpt: row.excerpt, content: row.content,
    category: row.category, subcategory: row.subcategory || "",
    coverUrl: row.cover_url || "", author: row.author, authorSignature: row.author_signature || "",
    seoTitle: row.seo_title || "", metaDescription: row.meta_description || "",
    createdAt: row.created_at, updatedAt: row.updated_at,
    published: Number(row.published) === 1, status: row.status || (Number(row.published) === 1 ? "published" : "draft"),
    views: Number(row.views) || 0,
  };
}
function validatePublication(input) {
  const title = cleanString(input?.title, 180);
  const content = cleanString(input?.content, 500_000);
  if (!title || !content.replace(/<[^>]*>/g, "").trim()) throw new Error("TITLE_AND_CONTENT_REQUIRED");
  const coverUrl = cleanString(input?.coverUrl, 2048);
  if (coverUrl && !/^https:\/\//i.test(coverUrl) && !/^data:image\/(?:png|jpe?g|webp);base64,[A-Za-z0-9+/=]+$/i.test(coverUrl)) throw new Error("COVER_MUST_BE_HTTPS_URL");
  if (coverUrl.startsWith("data:") && coverUrl.length > 245_000) throw new Error("COVER_TOO_LARGE");
  return {
    title, excerpt: cleanString(input?.excerpt, 320),
    content, category: cleanString(input?.category, 80, "Статьи") || "Статьи",
    subcategory: cleanString(input?.subcategory, 100),
    cover_url: coverUrl,
    author: cleanString(input?.author, 100, "Lina Winter") || "Lina Winter",
    author_signature: cleanString(input?.authorSignature, 40),
    seo_title: cleanString(input?.seoTitle, 180),
    meta_description: cleanString(input?.metaDescription, 320),
  };
}

const READER_SESSION_TTL_SECONDS = 30 * 24 * 60 * 60;
const PASSWORD_ITERATIONS = 100000;
const bytesToHex = (bytes) => [...bytes].map((value) => value.toString(16).padStart(2, "0")).join("");
function randomToken(size = 32) {
  const bytes = new Uint8Array(size);
  crypto.getRandomValues(bytes);
  return bytesToHex(bytes);
}
async function sha256Hex(value) {
  return bytesToHex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))));
}
async function hashPassword(password, saltHex, iterations = PASSWORD_ITERATIONS) {
  const salt = Uint8Array.from(saltHex.match(/.{2}/g) || [], (part) => parseInt(part, 16));
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations }, key, 256);
  return bytesToHex(new Uint8Array(bits));
}
function secureStringEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let mismatch = 0;
  for (let i = 0; i < a.length; i++) mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return mismatch === 0;
}
async function readerRateLimited(db, action, ip, limit = 8) {
  const row = await db.prepare("SELECT COUNT(*) AS total FROM account_rate_limits WHERE action=? AND ip=? AND attempted_at >= datetime('now','-15 minutes')").bind(action, ip).first();
  return Number(row?.total || 0) >= limit;
}
async function recordReaderAttempt(db, action, ip) {
  await db.prepare("INSERT INTO account_rate_limits (action,ip,attempted_at) VALUES (?,?,datetime('now'))").bind(action, ip).run();
  await db.prepare("DELETE FROM account_rate_limits WHERE attempted_at < datetime('now','-7 days')").run();
}
async function readerAccountTablesReady(db) {
  const row = await db.prepare(
    "SELECT COUNT(*) AS total FROM sqlite_master WHERE type='table' AND name IN ('users','user_roles','user_sessions','email_verification_tokens','password_reset_tokens','author_accounts','reader_favorites','reading_progress','account_rate_limits')"
  ).first();
  return Number(row?.total || 0) === 9;
}
async function sendVerificationEmail(env, email, displayName, token, returnUrl = "") {
  if (!env.RESEND_API_KEY || !env.MAIL_FROM) return false;
  const baseUrl = String(env.APP_BASE_URL || "https://ludmilaharitonova721-commits.github.io/mybook-reader").replace(/\/$/, "");
  const target = returnUrl || (baseUrl + "/account/");
  const link = target + (target.includes("?") ? "&" : "?") + "verify=" + encodeURIComponent(token);
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { "Authorization": "Bearer " + env.RESEND_API_KEY, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: env.MAIL_FROM,
        to: [email],
        subject: "Подтвердите адрес электронной почты — MyBook Universe",
        text: "Здравствуйте, " + displayName + "! Подтвердите адрес электронной почты, перейдя по ссылке: " + link + "\nСсылка действует 24 часа. Если вы не регистрировались, просто проигнорируйте это письмо.",
        html: '<p>Здравствуйте!</p><p>Чтобы подтвердить адрес электронной почты для MyBook Universe, перейдите по ссылке:</p><p><a href="' + link + '">Подтвердить адрес</a></p><p>Ссылка действует 24 часа. Если вы не регистрировались, проигнорируйте это письмо.</p>',
      }),
    });
    if (!response.ok) {
      let providerErrorName = "UnknownProviderError";
      try {
        const payload = await response.clone().json();
        const candidate = typeof payload?.name === "string" ? payload.name : "";
        if (/^[A-Za-z0-9_.-]{1,80}$/.test(candidate)) providerErrorName = candidate;
      } catch {
        // Do not log provider response bodies; they may contain personal data.
      }
      console.error("Resend email delivery failed", {
        httpStatus: response.status,
        errorName: providerErrorName,
      });
    }
    return response.ok;
  } catch (error) {
    console.error("Resend email request failed", {
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    return false;
  }
}
async function readerSession(db, token) {
  if (!token || token.length < 32 || token.length > 256) return null;
  const tokenHash = await sha256Hex(token);
  const row = await db.prepare(
    "SELECT u.id,u.email,u.display_name,u.status,s.id AS session_id FROM user_sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.revoked_at IS NULL AND s.expires_at > ? AND u.status='active'"
  ).bind(tokenHash, new Date().toISOString()).first();
  if (!row) return null;
  const roles = await db.prepare("SELECT role FROM user_roles WHERE user_id=? ORDER BY role").bind(row.id).all();
  await db.prepare("UPDATE user_sessions SET last_seen_at=? WHERE id=?").bind(new Date().toISOString(), row.session_id).run();
  return { id: row.id, email: row.email, displayName: row.display_name, roles: (roles.results || []).map((item) => item.role) };
}

async function isRateLimited(db, ip) {
  const row = await db.prepare("SELECT COUNT(*) AS total FROM auth_attempts WHERE ip = ? AND attempted_at >= datetime('now', '-15 minutes')").bind(ip).first();
  return Number(row?.total || 0) >= 10;
}
async function recordAttempt(db, ip) {
  await db.prepare("INSERT INTO auth_attempts (ip, attempted_at) VALUES (?, datetime('now'))").bind(ip).run();
}
async function requireAdmin(request, env) {
  return verifyToken(getBearer(request), env.SESSION_SECRET);
}

async function creatorIdentity(request, env) {
  if (await requireAdmin(request, env)) return { id: "owner", role: "owner", name: "Lina", slug: "lina" };
  const account = await readerSession(env.DB, getBearer(request));
  if (!account || !account.roles.includes("author")) return null;
  const link = await env.DB.prepare("SELECT author_slug FROM author_accounts WHERE user_id=?").bind(account.id).first();
  if (!link) return null;
  return { id: account.id, role: "author", name: account.displayName, slug: link.author_slug };
}
function creatorWorkApi(row, origin) {
  return {
    id: row.id, kind: row.kind, title: row.title, author: row.author_name, authorSlug: row.author_slug || "",
    genre: row.genre || "", description: row.description || "", body: row.body || "",
    fileName: row.file_name || "", contentType: row.content_type || "", fileFormat: row.file_format || "",
    coverUrl: row.cover_key ? origin + "/api/creator/media/" + row.id + "/cover" : "",
    fileUrl: row.object_key ? origin + "/api/creator/media/" + row.id + "/file" : "",
    status: row.status, isPublic: row.status === "published", rightsConfirmed: Number(row.rights_confirmed) === 1,
    views: Number(row.views || 0), createdAt: row.created_at, updatedAt: row.updated_at,
  };
}
function safeUploadName(value) {
  return String(value || "file").normalize("NFKC").replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/^-+|-+$/g, "").slice(-100) || "file";
}
async function validateCreatorObject(bucket, key, ownerId) {
  if (!key) return true;
  if (typeof key !== "string" || key.length > 500 || !/^[a-zA-Z0-9_/-]+$/.test(key)) return false;
  const object = await bucket.head(key);
  return Boolean(object && object.customMetadata?.ownerId === ownerId);
}


const TRANSLATION_API_BASE_URL = "https://libretranslate-engine-lina.onrender.com";
async function translationRateLimited(db, ip) {
  const row = await db.prepare(
    "SELECT COUNT(*) AS total FROM translation_rate_limits WHERE ip=? AND attempted_at >= datetime('now','-15 minutes')"
  ).bind(ip).first();
  return Number(row?.total || 0) >= 240;
}
async function recordTranslationAttempt(db, ip) {
  await db.prepare("INSERT INTO translation_rate_limits (ip,attempted_at) VALUES (?,datetime('now'))").bind(ip).run();
  await db.prepare("DELETE FROM translation_rate_limits WHERE attempted_at < datetime('now','-7 days')").run();
}

export default {
  async fetch(request, env) {
    const cors = corsHeaders(request);
    const origin = request.headers.get("Origin");
    if (request.method === "OPTIONS") {
      if (!ALLOWED_ORIGINS.has(origin)) return new Response(null, { status: 403 });
      return new Response(null, { status: 204, headers: cors });
    }
    if (origin && !ALLOWED_ORIGINS.has(origin)) return json({ error: "ORIGIN_NOT_ALLOWED" }, 403);
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/$/, "") || "/";
    // The public Render preview may read production public data and use the
    // translation proxy, but must never create accounts or mutate live content.
    if (PREVIEW_ORIGINS.has(origin) &&
        request.method !== "GET" &&
        !(request.method === "POST" && path === "/api/translation/translate")) {
      return json({ error: "PREVIEW_READ_ONLY" }, 403, cors);
    }
    let diagnosticStage = "request";

    try {
      if (request.method === "GET" && (path === "/" || path === "/health")) {
        return json({ ok: true, service: "my-book-reader-api", version: 1 }, 200, cors);
      }
      if (!env.DB) return json({ error: "DATABASE_BINDING_MISSING" }, 500, cors);

      // Translation proxy keeps browser clients independent of upstream CORS
      // and never exposes provider credentials or document contents in logs.
      if (path === "/api/admin/users" || path === "/api/admin/author-accounts") {
        if (!(await readerAccountTablesReady(env.DB))) {
          return json({ error: "ACCOUNT_SYSTEM_NOT_READY" }, 503, cors);
        }
      }

      if (
        path.startsWith("/api/creator/") ||
        path.startsWith("/api/author/") ||
        path === "/api/admin/author-accounts" ||
        path === "/api/admin/creator-works" ||
        path.startsWith("/api/admin/creator-work-comments/")
      ) {
        const creatorTables = await env.DB.prepare(
          "SELECT COUNT(*) AS total FROM sqlite_master WHERE type='table' AND name IN ('creator_works','creator_work_comments')"
        ).first();
        if (Number(creatorTables?.total || 0) !== 2) {
          return json({ error: "CREATOR_SYSTEM_NOT_READY" }, 503, cors);
        }
      }

      if (request.method === "GET" && path === "/api/translation/languages") {
        const upstream = await fetch(TRANSLATION_API_BASE_URL + "/languages", {
          headers: { Accept: "application/json" },
        });
        if (!upstream.ok) return json({ error: "TRANSLATION_PROVIDER_UNAVAILABLE" }, 502, cors);
        const languages = await upstream.json().catch(() => null);
        if (!Array.isArray(languages)) return json({ error: "TRANSLATION_PROVIDER_INVALID_RESPONSE" }, 502, cors);
        return json(languages, 200, cors);
      }

      if (request.method === "POST" && path === "/api/translation/translate") {
        const body = await readJson(request);
        const texts = Array.isArray(body?.q) ? body.q : [body?.q];
        const validCode = (value) => typeof value === "string" && /^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})?$/.test(value);
        if (!texts.length || texts.length > 8 ||
            texts.some((value) => typeof value !== "string" || !value.trim() || value.length > 5000) ||
            !validCode(body?.target) ||
            !(body?.source === "auto" || validCode(body?.source)) ||
            (body?.format !== undefined && body.format !== "text")) {
          return json({ error: "INVALID_TRANSLATION_REQUEST" }, 400, cors);
        }
        const totalChars = texts.reduce((sum, value) => sum + value.length, 0);
        if (totalChars > 20000) return json({ error: "TRANSLATION_BATCH_TOO_LARGE" }, 413, cors);
        const ip = request.headers.get("CF-Connecting-IP") || "unknown";
        if (await translationRateLimited(env.DB, ip)) return json({ error: "TRANSLATION_RATE_LIMITED" }, 429, cors);
        await recordTranslationAttempt(env.DB, ip);
        const upstream = await fetch(TRANSLATION_API_BASE_URL + "/translate", {
          method: "POST",
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify({ q: texts, source: body.source, target: body.target, format: "text" }),
        });
        const payload = await upstream.json().catch(() => null);
        const translatedText = payload?.translatedText;
        if (!upstream.ok || !Array.isArray(translatedText) || translatedText.length !== texts.length ||
            translatedText.some((value) => typeof value !== "string" || !value.trim())) {
          return json({ error: "TRANSLATION_PROVIDER_FAILED" }, 502, cors);
        }
        return json({ translatedText }, 200, cors);
      }


      // Reader accounts. These routes are inactive until migration 0005 is applied.
      if (path.startsWith("/api/account/") || ["/api/auth/register", "/api/auth/verify-email", "/api/auth/reader-login", "/api/auth/logout"].includes(path)) {
        diagnosticStage = "reader_account_schema_check";
        if (!(await readerAccountTablesReady(env.DB))) return json({ error: "ACCOUNT_SYSTEM_NOT_READY" }, 503, cors);
      }

      if (request.method === "POST" && path === "/api/auth/register") {
        diagnosticStage = "registration_configuration_check";
        if (!env.RESEND_API_KEY || !env.MAIL_FROM) return json({ error: "REGISTRATION_NOT_CONFIGURED" }, 503, cors);
        const ip = request.headers.get("CF-Connecting-IP") || "unknown";
        diagnosticStage = "registration_rate_limit_check";
        if (await readerRateLimited(env.DB, "register", ip, 5)) return json({ error: "TOO_MANY_ATTEMPTS" }, 429, cors);
        diagnosticStage = "registration_record_attempt";
        await recordReaderAttempt(env.DB, "register", ip);
        diagnosticStage = "registration_parse_request";
        const body = await readJson(request);
        const email = cleanString(body?.email, 254).toLowerCase();
        const displayName = cleanString(body?.displayName, 100);
        const password = typeof body?.password === "string" ? body.password : "";
        let returnUrl = cleanString(body?.returnUrl, 500);
        if (returnUrl) {
          try {
            const parsedReturn = new URL(returnUrl);
            if (!ALLOWED_ORIGINS.has(parsedReturn.origin) || !(parsedReturn.pathname.endsWith("/account/") || parsedReturn.pathname.endsWith("/studio/verify/")) || parsedReturn.username || parsedReturn.password) {
              return json({ error: "INVALID_RETURN_URL" }, 400, cors);
            }
            returnUrl = parsedReturn.origin + parsedReturn.pathname;
          } catch {
            return json({ error: "INVALID_RETURN_URL" }, 400, cors);
          }
        }
        const emailParts = email.split("@");
        const emailDomain = emailParts[1] || "";
        if (emailParts.length !== 2 || !emailParts[0] || !emailDomain.includes(".") || emailDomain.startsWith(".") || emailDomain.endsWith(".") || !displayName || password.length < 12 || password.length > 128) {
          return json({ error: "INVALID_REGISTRATION_DETAILS" }, 400, cors);
        }
        diagnosticStage = "registration_lookup_existing_user";
        const existing = await env.DB.prepare("SELECT id FROM users WHERE email=?").bind(email).first();
        if (existing) return json({ ok: true, message: "Если адрес можно использовать, письмо с подтверждением будет отправлено." }, 202, cors);
        const id = crypto.randomUUID();
        const salt = randomToken(16);
        diagnosticStage = "registration_hash_password";
        const passwordHash = await hashPassword(password, salt);
        const now = new Date().toISOString();
        const token = randomToken(32);
        const tokenHash = await sha256Hex(token);
        diagnosticStage = "registration_insert_account_records";
        await env.DB.batch([
          env.DB.prepare("INSERT INTO users (id,email,display_name,password_hash,password_salt,password_iterations,status,created_at,updated_at) VALUES (?,?,?,?,?,?, 'pending',?,?)")
            .bind(id, email, displayName, passwordHash, salt, PASSWORD_ITERATIONS, now, now),
          env.DB.prepare("INSERT INTO user_roles (user_id,role,granted_by,granted_at) VALUES (?,'reader','system',?)").bind(id, now),
          env.DB.prepare("INSERT INTO email_verification_tokens (id,user_id,token_hash,created_at,expires_at) VALUES (?,?,?,?,?)")
            .bind(crypto.randomUUID(), id, tokenHash, now, new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString()),
        ]);
        diagnosticStage = "registration_send_verification_email";
        const delivered = await sendVerificationEmail(env, email, displayName, token, returnUrl);
        if (!delivered) {
          diagnosticStage = "registration_rollback_after_email_failure";
          await env.DB.batch([
            env.DB.prepare("DELETE FROM email_verification_tokens WHERE user_id=?").bind(id),
            env.DB.prepare("DELETE FROM user_roles WHERE user_id=?").bind(id),
            env.DB.prepare("DELETE FROM users WHERE id=?").bind(id),
          ]);
          return json({ error: "EMAIL_DELIVERY_UNAVAILABLE" }, 503, cors);
        }
        diagnosticStage = "registration_complete";
        return json({ ok: true, message: "Проверьте почту и подтвердите адрес. Ссылка действует 24 часа." }, 202, cors);
      }

      if (request.method === "POST" && path === "/api/auth/verify-email") {
        const ip = request.headers.get("CF-Connecting-IP") || "unknown";
        if (await readerRateLimited(env.DB, "verify_email", ip, 10)) return json({ error: "TOO_MANY_ATTEMPTS" }, 429, cors);
        await recordReaderAttempt(env.DB, "verify_email", ip);
        const body = await readJson(request);
        const token = cleanString(body?.token, 128);
        if (token.length < 32) return json({ error: "INVALID_OR_EXPIRED_TOKEN" }, 400, cors);
        const tokenHash = await sha256Hex(token);
        const now = new Date().toISOString();
        const verified = await env.DB.batch([
          env.DB.prepare("UPDATE email_verification_tokens SET used_at=? WHERE token_hash=? AND used_at IS NULL AND expires_at > ?")
            .bind(now, tokenHash, now),
          env.DB.prepare("UPDATE users SET status='active',email_verified_at=?,updated_at=? WHERE status='pending' AND id=(SELECT user_id FROM email_verification_tokens WHERE token_hash=? AND used_at=?)")
            .bind(now, now, tokenHash, now),
        ]);
        if (!Number(verified?.[0]?.meta?.changes || 0) || !Number(verified?.[1]?.meta?.changes || 0)) {
          return json({ error: "INVALID_OR_EXPIRED_TOKEN" }, 400, cors);
        }
        return json({ ok: true, message: "Почта подтверждена. Теперь можно войти." }, 200, cors);
      }

      if (request.method === "POST" && path === "/api/auth/reader-login") {
        const ip = request.headers.get("CF-Connecting-IP") || "unknown";
        if (await readerRateLimited(env.DB, "login", ip, 10)) return json({ error: "TOO_MANY_ATTEMPTS" }, 429, cors);
        await recordReaderAttempt(env.DB, "login", ip);
        const body = await readJson(request);
        const email = cleanString(body?.email, 254).toLowerCase();
        const password = typeof body?.password === "string" ? body.password : "";
        const user = await env.DB.prepare("SELECT id,email,display_name,password_hash,password_salt,password_iterations,status FROM users WHERE email=?").bind(email).first();
        const candidate = await hashPassword(password, user?.password_salt || "6d79626f6f6b2d756e697665727365", Number(user?.password_iterations) || PASSWORD_ITERATIONS);
        if (!user || user.status !== "active" || !secureStringEqual(candidate, user.password_hash)) return json({ error: "INVALID_CREDENTIALS" }, 401, cors);
        const token = randomToken(32);
        const now = new Date().toISOString();
        const expiresAt = new Date(Date.now() + READER_SESSION_TTL_SECONDS * 1000).toISOString();
        await env.DB.prepare("INSERT INTO user_sessions (id,user_id,token_hash,created_at,expires_at,last_seen_at) VALUES (?,?,?,?,?,?)")
          .bind(crypto.randomUUID(), user.id, await sha256Hex(token), now, expiresAt, now).run();
        const roles = await env.DB.prepare("SELECT role FROM user_roles WHERE user_id=? ORDER BY role").bind(user.id).all();
        return json({ token, expiresIn: READER_SESSION_TTL_SECONDS, user: { id: user.id, email: user.email, displayName: user.display_name, roles: (roles.results || []).map((item) => item.role) } }, 200, cors);
      }

      if (request.method === "GET" && path === "/api/account/me") {
        const user = await readerSession(env.DB, getBearer(request));
        if (!user) return json({ error: "UNAUTHORIZED" }, 401, cors);
        return json({ user }, 200, cors);
      }

      if (request.method === "POST" && path === "/api/auth/logout") {
        const token = getBearer(request);
        if (token) await env.DB.prepare("UPDATE user_sessions SET revoked_at=? WHERE token_hash=? AND revoked_at IS NULL")
          .bind(new Date().toISOString(), await sha256Hex(token)).run();
        return json({ ok: true }, 200, cors);
      }

      if (request.method === "POST" && path === "/api/auth/login") {
        if (!env.ADMIN_EMAIL || !env.ADMIN_PASSWORD || !env.SESSION_SECRET) return json({ error: "AUTH_NOT_CONFIGURED" }, 503, cors);
        await env.DB.prepare("CREATE TABLE IF NOT EXISTS auth_attempts (id INTEGER PRIMARY KEY AUTOINCREMENT, ip TEXT NOT NULL, attempted_at TEXT NOT NULL)").run();
        const ip = request.headers.get("CF-Connecting-IP") || "unknown";
        if (await isRateLimited(env.DB, ip)) return json({ error: "TOO_MANY_ATTEMPTS" }, 429, cors);
        const body = await readJson(request);
        const email = (cleanString(body?.email, 254) || String(env.ADMIN_EMAIL).trim()).toLowerCase();
        const validEmail = safeEqual(email, String(env.ADMIN_EMAIL).trim().toLowerCase());
        const validPassword = safeEqual(String(body?.password || ""), env.ADMIN_PASSWORD);
        await recordAttempt(env.DB, ip);
        if (!validEmail || !validPassword) return json({ error: "INVALID_CREDENTIALS" }, 401, cors);
        const token = await issueToken(env.SESSION_SECRET);
        return json({ token, expiresIn: SESSION_TTL_SECONDS, user: { name: "Lina", email, role: "owner" } }, 200, cors);
      }

      if (request.method === "GET" && path === "/api/publications") {
        const rows = await env.DB.prepare("SELECT id,title,excerpt,category,subcategory,cover_url,author,author_signature,created_at,updated_at,published,views,status FROM publications WHERE published = 1 AND status = 'published' ORDER BY created_at DESC LIMIT 100").all();
        return json({ items: (rows.results || []).map(toApi) }, 200, { ...cors, "cache-control": "public, max-age=60" });
      }

      const match = path.match(/^\/api\/publications\/([A-Za-z0-9_-]{1,100})$/);
      if (request.method === "GET" && match) {
        const row = await env.DB.prepare("SELECT * FROM publications WHERE id = ? AND published = 1 AND status = 'published'").bind(match[1]).first();
        if (!row) return json({ error: "NOT_FOUND" }, 404, cors);
        await env.DB.prepare("UPDATE publications SET views = views + 1 WHERE id = ?").bind(match[1]).run();
        row.views = Number(row.views || 0) + 1;
        return json({ item: toApi(row) }, 200, cors);
      }

      if (path === "/api/admin/publications" && request.method === "GET") {
        if (!(await requireAdmin(request, env))) return json({ error: "UNAUTHORIZED" }, 401, cors);
        const rows = await env.DB.prepare("SELECT * FROM publications ORDER BY updated_at DESC LIMIT 300").all();
        return json({ items: (rows.results || []).map(toApi) }, 200, cors);
      }

      if (path === "/api/admin/publications" && request.method === "POST") {
        if (!(await requireAdmin(request, env))) return json({ error: "UNAUTHORIZED" }, 401, cors);
        const body = await readJson(request);
        const fields = validatePublication(body);
        const status = normalizeStatus(body.status) || "draft";
        const id = cleanString(body.id, 100) || crypto.randomUUID();
        const now = new Date().toISOString();
        await env.DB.prepare("INSERT INTO publications (id,title,excerpt,content,category,cover_url,author,created_at,updated_at,published,views,subcategory,author_signature,seo_title,meta_description,status) VALUES (?,?,?,?,?,?,?,?,?, ?,0,?,?,?,?,?)")
          .bind(id, fields.title, fields.excerpt, fields.content, fields.category, fields.cover_url, fields.author, now, now, status === "published" ? 1 : 0, fields.subcategory, fields.author_signature, fields.seo_title, fields.meta_description, status).run();
        return json({ item: { id, ...fields, coverUrl: fields.cover_url, authorSignature: fields.author_signature, seoTitle: fields.seo_title, metaDescription: fields.meta_description, createdAt: now, updatedAt: now, published: status === "published", status, views: 0 } }, 201, cors);
      }

      if (match && path.startsWith("/api/publications/") && request.method === "PATCH") {
        if (!(await requireAdmin(request, env))) return json({ error: "UNAUTHORIZED" }, 401, cors);
        const body = await readJson(request);
        const existing = await env.DB.prepare("SELECT * FROM publications WHERE id = ?").bind(match[1]).first();
        if (!existing) return json({ error: "NOT_FOUND" }, 404, cors);
        const fields = validatePublication({ ...toApi(existing), ...body });
        const status = normalizeStatus(body.status) || existing.status || (existing.published ? "published" : "draft");
        const now = new Date().toISOString();
        await env.DB.prepare("UPDATE publications SET title=?,excerpt=?,content=?,category=?,cover_url=?,author=?,updated_at=?,published=?,subcategory=?,author_signature=?,seo_title=?,meta_description=?,status=? WHERE id=?")
          .bind(fields.title, fields.excerpt, fields.content, fields.category, fields.cover_url, fields.author, now, status === "published" ? 1 : 0, fields.subcategory, fields.author_signature, fields.seo_title, fields.meta_description, status, match[1]).run();
        return json({ ok: true, id: match[1], status }, 200, cors);
      }

      if (match && path.startsWith("/api/publications/") && request.method === "DELETE") {
        if (!(await requireAdmin(request, env))) return json({ error: "UNAUTHORIZED" }, 401, cors);
        await env.DB.prepare("DELETE FROM publications WHERE id = ?").bind(match[1]).run();
        return json({ ok: true }, 200, cors);
      }


      // Shared online book library
      if (request.method === "GET" && path === "/api/books") {
        const query = cleanString(url.searchParams.get("q"), 160).toLocaleLowerCase("ru");
        const author = cleanString(url.searchParams.get("author"), 160);
        const genre = cleanString(url.searchParams.get("genre"), 100);
        const letter = cleanString(url.searchParams.get("letter"), 2).toLocaleUpperCase("ru");
        const limit = Math.min(200, Math.max(1, Number(url.searchParams.get("limit") || 100)));
        const rows = await env.DB.prepare(
          "SELECT id,title,author,genre,description,publisher,publication_year,isbn,page_count,language,word_count,char_count,reading_minutes,cover_url,source_url,file_format,size_bytes,created_at,views,rating_sum,rating_count FROM library_books WHERE published=1 AND rights_confirmed=1 ORDER BY created_at DESC LIMIT 500"
        ).all();
        const items = (rows.results || []).filter((row) => {
          const haystack = (row.title + " " + row.author + " " + row.genre).toLocaleLowerCase("ru");
          return (!query || haystack.includes(query))
            && (!author || row.author === author)
            && (!genre || row.genre.split(/[,;]+/).map((value) => value.trim()).includes(genre))
            && (!letter || (url.searchParams.get("by") === "author" ? row.author : row.title).trim().charAt(0).toLocaleUpperCase("ru") === letter);
        }).slice(0, limit).map((row) => ({
          id: row.id, title: row.title, author: row.author, genre: row.genre,
          description: row.description, publisher: row.publisher, publicationYear: row.publication_year,
          isbn: row.isbn, pageCount: row.page_count, language: row.language,
          wordCount: Number(row.word_count || 0), charCount: Number(row.char_count || 0),
          readingMinutes: Number(row.reading_minutes || 0), coverUrl: row.cover_url,
          sourceUrl: row.source_url, fileFormat: row.file_format, sizeBytes: Number(row.size_bytes || 0),
          createdAt: row.created_at, views: Number(row.views || 0),
          rating: Number(row.rating_count || 0) ? Number((row.rating_sum / row.rating_count).toFixed(2)) : 0,
          ratingCount: Number(row.rating_count || 0), hasFile: Boolean(row.object_key || row.text_content || row.source_url),
        }));
        return json({ items }, 200, { ...cors, "cache-control": "public, max-age=60" });
      }

      if (request.method === "GET" && path === "/api/admin/books") {
        if (!(await requireAdmin(request, env))) return json({ error: "UNAUTHORIZED" }, 401, cors);
        const rows = await env.DB.prepare("SELECT * FROM library_books ORDER BY updated_at DESC LIMIT 300").all();
        return json({ items: (rows.results || []).map((row) => ({
          id: row.id, title: row.title, author: row.author, genre: row.genre, description: row.description,
          publisher: row.publisher, publicationYear: row.publication_year, isbn: row.isbn,
          pageCount: row.page_count, language: row.language, coverUrl: row.cover_url,
          fileFormat: row.file_format, createdAt: row.created_at, updatedAt: row.updated_at,
          published: Number(row.published) === 1, views: Number(row.views || 0),
          rating: Number(row.rating_count || 0) ? Number((row.rating_sum / row.rating_count).toFixed(2)) : 0,
          ratingCount: Number(row.rating_count || 0),
        })) }, 200, cors);
      }

      if (request.method === "POST" && path === "/api/admin/books") {
        if (!(await requireAdmin(request, env))) return json({ error: "UNAUTHORIZED" }, 401, cors);
        const length = Number(request.headers.get("content-length") || 0);
        if (length > 96 * 1024 * 1024) return json({ error: "BOOK_FILE_TOO_LARGE_MAX_95_MB" }, 413, cors);
        const form = await request.formData();
        const title = cleanString(form.get("title"), 240);
        const author = cleanString(form.get("author"), 180);
        const genre = cleanString(form.get("genre"), 140, "Разное") || "Разное";
        const rightsConfirmed = form.get("rightsConfirmed") === "true";
        if (!title || !rightsConfirmed) return json({ error: "TITLE_AND_RIGHTS_CONFIRMATION_REQUIRED" }, 400, cors);
        const coverUrl = cleanString(form.get("coverUrl"), 2048);
        if (coverUrl && !/^https:\/\//i.test(coverUrl)) return json({ error: "COVER_URL_MUST_BE_HTTPS" }, 400, cors);
        const sourceUrl = cleanString(form.get("sourceUrl"), 2048);
        if (sourceUrl) {
          let parsed;
          try { parsed = new URL(sourceUrl); } catch { return json({ error: "INVALID_SOURCE_URL" }, 400, cors); }
          if (parsed.protocol !== "https:" || parsed.username || parsed.password) return json({ error: "SOURCE_URL_MUST_BE_HTTPS" }, 400, cors);
        }
        const description = cleanString(form.get("description"), 5000);
        const publisher = cleanString(form.get("publisher"), 180);
        const yearValue = cleanString(form.get("publicationYear"), 4);
        const publicationYear = yearValue && /^\d{4}$/.test(yearValue) ? Number(yearValue) : null;
        const isbn = cleanString(form.get("isbn"), 32);
        const pageValue = Number(form.get("pageCount") || 0);
        const pageCount = Number.isInteger(pageValue) && pageValue > 0 && pageValue <= 100000 ? pageValue : null;
        const language = cleanString(form.get("language"), 80);
        const file = form.get("file");
        let objectKey = "", contentType = "", fileFormat = "", sizeBytes = 0, textContent = "";
        if (file && typeof file === "object" && "stream" in file && "size" in file && file.size > 0) {
          if (file.size > 95 * 1024 * 1024) return json({ error: "BOOK_FILE_TOO_LARGE_MAX_95_MB" }, 413, cors);
          const extension = String(file.name || "").split(".").pop().toLowerCase();
          const types = { pdf: "application/pdf", epub: "application/epub+zip", txt: "text/plain; charset=utf-8" };
          if (!Object.hasOwn(types, extension)) return json({ error: "SUPPORTED_BOOK_FORMATS_PDF_EPUB_TXT" }, 415, cors);
          contentType = types[extension];
          fileFormat = extension;
          if (!env.LIBRARY_BUCKET) return json({ error: "R2_LIBRARY_BUCKET_NOT_CONFIGURED" }, 503, cors);
          const id = crypto.randomUUID();
          objectKey = "library/" + id + "/book." + extension;
          sizeBytes = Number(file.size);
          await env.LIBRARY_BUCKET.put(objectKey, file.stream(), { httpMetadata: { contentType }, customMetadata: { bookId: id, originalName: cleanString(file.name, 180) } });
          const now = new Date().toISOString();
          try {
            await env.DB.prepare("INSERT INTO library_books (id,title,author,genre,description,publisher,publication_year,isbn,page_count,language,cover_url,source_url,object_key,content_type,file_format,size_bytes,rights_confirmed,published,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,1,1,?,?)")
              .bind(id, title, author, genre, description, publisher, publicationYear, isbn, pageCount, language, coverUrl, "", objectKey, contentType, fileFormat, sizeBytes, now, now).run();
          } catch (error) { await env.LIBRARY_BUCKET.delete(objectKey); throw error; }
          return json({ ok: true, id, published: true, fileFormat, sizeBytes }, 201, cors);
        }
        textContent = cleanString(form.get("textContent"), 500000);
        if (!textContent && !sourceUrl) return json({ error: "BOOK_FILE_OR_TEXT_OR_HTTPS_SOURCE_REQUIRED" }, 400, cors);
        const words = textContent ? textContent.trim().split(/\s+/u).length : 0;
        const chars = textContent.length;
        fileFormat = textContent ? "txt" : "link";
        const id = crypto.randomUUID();
        const now = new Date().toISOString();
        await env.DB.prepare("INSERT INTO library_books (id,title,author,genre,description,publisher,publication_year,isbn,page_count,language,word_count,char_count,reading_minutes,cover_url,source_url,file_format,text_content,rights_confirmed,published,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,1,1,?,?)")
          .bind(id, title, author, genre, description, publisher, publicationYear, isbn, pageCount, language, words, chars, words ? Math.ceil(words / 200) : 0, coverUrl, sourceUrl, fileFormat, textContent, now, now).run();
        return json({ ok: true, id, published: true, fileFormat }, 201, cors);
      }

      const adminBookMatch = path.match(/^\/api\/admin\/books\/([A-Za-z0-9_-]{1,100})$/);
      if (request.method === "PATCH" && adminBookMatch) {
        if (!(await requireAdmin(request, env))) return json({ error: "UNAUTHORIZED" }, 401, cors);
        const body = await readJson(request);
        if (typeof body?.published !== "boolean") return json({ error: "PUBLISHED_FLAG_REQUIRED" }, 400, cors);
        const existing = await env.DB.prepare("SELECT id,object_key,text_content,source_url,rights_confirmed FROM library_books WHERE id=?").bind(adminBookMatch[1]).first();
        if (!existing) return json({ error: "BOOK_NOT_FOUND" }, 404, cors);
        if (body.published && Number(existing.rights_confirmed) !== 1) return json({ error: "RIGHTS_CONFIRMATION_REQUIRED" }, 403, cors);
        if (body.published && !existing.object_key && !existing.text_content && !existing.source_url) return json({ error: "BOOK_SOURCE_REQUIRED" }, 400, cors);
        await env.DB.prepare("UPDATE library_books SET published=?,updated_at=? WHERE id=?").bind(body.published ? 1 : 0, new Date().toISOString(), adminBookMatch[1]).run();
        return json({ ok: true, published: body.published }, 200, cors);
      }

      const publicBookMatch = path.match(/^\/api\/books\/([A-Za-z0-9_-]{1,100})$/);
      if (request.method === "GET" && publicBookMatch) {
        const row = await env.DB.prepare("SELECT * FROM library_books WHERE id=? AND published=1 AND rights_confirmed=1").bind(publicBookMatch[1]).first();
        if (!row) return json({ error: "NOT_FOUND" }, 404, cors);
        await env.DB.prepare("UPDATE library_books SET views=views+1 WHERE id=?").bind(publicBookMatch[1]).run();
        const ratings = await env.DB.prepare("SELECT rating FROM library_book_ratings WHERE book_id=? ORDER BY created_at DESC LIMIT 20").bind(publicBookMatch[1]).all();
        return json({ item: {
          id: row.id, title: row.title, author: row.author, genre: row.genre, description: row.description,
          publisher: row.publisher, publicationYear: row.publication_year, isbn: row.isbn,
          pageCount: row.page_count, language: row.language, wordCount: Number(row.word_count || 0),
          charCount: Number(row.char_count || 0), readingMinutes: Number(row.reading_minutes || 0),
          coverUrl: row.cover_url, sourceUrl: row.source_url, fileFormat: row.file_format,
          createdAt: row.created_at, views: Number(row.views || 0) + 1,
          rating: Number(row.rating_count || 0) ? Number((row.rating_sum / row.rating_count).toFixed(2)) : 0,
          ratingCount: Number(row.rating_count || 0), content: row.text_content || "",
          hasFile: Boolean(row.object_key || row.text_content || row.source_url),
        } }, 200, cors);
      }

      const publicBookFileMatch = path.match(/^\/api\/books\/([A-Za-z0-9_-]{1,100})\/file$/);
      if (request.method === "GET" && publicBookFileMatch) {
        const row = await env.DB.prepare("SELECT object_key,content_type,size_bytes,title,text_content,source_url FROM library_books WHERE id=? AND published=1 AND rights_confirmed=1").bind(publicBookFileMatch[1]).first();
        if (!row) return json({ error: "NOT_FOUND" }, 404, cors);
        if (row.source_url) return Response.redirect(row.source_url, 302);
        if (row.text_content) return new Response(row.text_content, { status: 200, headers: { ...cors, "Content-Type": "text/plain; charset=utf-8", "Content-Disposition": "inline; filename*=UTF-8''book.txt" } });
        if (!row.object_key || !env.LIBRARY_BUCKET) return json({ error: "BOOK_FILE_NOT_FOUND" }, 404, cors);
        const total = Number(row.size_bytes || 0);
        const rangeHeader = request.headers.get("Range") || "";
        let object, status = 200, start = 0, end = Math.max(0, total - 1);
        if (rangeHeader) {
          const rangeMatch = rangeHeader.match(/^bytes=(\d+)-(\d*)$/);
          if (!rangeMatch || !total) return new Response(null, { status: 416, headers: { ...cors, "Content-Range": "bytes */" + total } });
          start = Number(rangeMatch[1]); end = rangeMatch[2] ? Math.min(Number(rangeMatch[2]), total - 1) : total - 1;
          if (start > end || start >= total) return new Response(null, { status: 416, headers: { ...cors, "Content-Range": "bytes */" + total } });
          object = await env.LIBRARY_BUCKET.get(row.object_key, { range: { offset: start, length: end - start + 1 } });
          status = 206;
        } else object = await env.LIBRARY_BUCKET.get(row.object_key);
        if (!object) return json({ error: "BOOK_FILE_NOT_FOUND" }, 404, cors);
        const headers = { ...cors, "Content-Type": row.content_type || "application/octet-stream", "Accept-Ranges": "bytes", "Cache-Control": "public, max-age=3600", "Content-Length": String(status === 206 ? end - start + 1 : total) };
        if (status === 206) headers["Content-Range"] = "bytes " + start + "-" + end + "/" + total;
        if (object.httpEtag) headers.ETag = object.httpEtag;
        headers["Content-Disposition"] = "inline";
        return new Response(object.body, { status, headers });
      }

      if (request.method === "POST" && path.match(/^\/api\/books\/[A-Za-z0-9_-]{1,100}\/rating$/)) {
        const ratingMatch = path.match(/^\/api\/books\/([A-Za-z0-9_-]{1,100})\/rating$/);
        const body = await readJson(request);
        const rating = Number(body?.rating);
        const visitorKey = cleanString(body?.visitorKey, 100);
        if (!Number.isInteger(rating) || rating < 1 || rating > 5 || visitorKey.length < 16) return json({ error: "INVALID_RATING" }, 400, cors);
        const exists = await env.DB.prepare("SELECT id FROM library_books WHERE id=? AND published=1 AND rights_confirmed=1").bind(ratingMatch[1]).first();
        if (!exists) return json({ error: "BOOK_NOT_FOUND" }, 404, cors);
        const old = await env.DB.prepare("SELECT id,rating FROM library_book_ratings WHERE book_id=? AND visitor_key=?").bind(ratingMatch[1], visitorKey).first();
        const now = new Date().toISOString();
        if (old) {
          await env.DB.prepare("UPDATE library_books SET rating_sum=rating_sum-?+? WHERE id=?").bind(Number(old.rating), rating, ratingMatch[1]).run();
          await env.DB.prepare("UPDATE library_book_ratings SET rating=?,updated_at=? WHERE id=?").bind(rating, now, old.id).run();
        } else {
          await env.DB.prepare("INSERT INTO library_book_ratings (id,book_id,visitor_key,rating,created_at,updated_at) VALUES (?,?,?,?,?,?)").bind(crypto.randomUUID(), ratingMatch[1], visitorKey, rating, now, now).run();
          await env.DB.prepare("UPDATE library_books SET rating_sum=rating_sum+?,rating_count=rating_count+1 WHERE id=?").bind(rating, ratingMatch[1]).run();
        }
        const updated = await env.DB.prepare("SELECT rating_sum,rating_count FROM library_books WHERE id=?").bind(ratingMatch[1]).first();
        return json({ ok: true, rating: Number((updated.rating_sum / updated.rating_count).toFixed(2)), ratingCount: Number(updated.rating_count) }, 200, cors);
      }

      // Creator applications and public author profiles
      if (request.method === "POST" && path === "/api/creator-submissions") {
        const body = await readJson(request);
        const type = ["author", "narrator", "both"].includes(body?.type) ? body.type : "";
        const displayName = cleanString(body?.displayName, 120);
        const email = cleanString(body?.email, 254).toLowerCase();
        const contact = cleanString(body?.contact, 240);
        const bio = cleanString(body?.bio, 5000);
        const interests = cleanString(body?.interests, 1000);
        const workTitle = cleanString(body?.workTitle, 240);
        const sampleUrl = cleanString(body?.sampleUrl, 2048);
        const message = cleanString(body?.message, 2000);
        if (!type || !displayName || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: "NAME_EMAIL_AND_APPLICATION_TYPE_REQUIRED" }, 400, cors);
        if (body?.privacyConsent !== true) return json({ error: "PRIVACY_CONSENT_REQUIRED" }, 400, cors);
        if ((type === "author" || type === "both") && body?.rightsConfirmed !== true) return json({ error: "AUTHOR_RIGHTS_CONFIRMATION_REQUIRED" }, 400, cors);
        if ((type === "narrator" || type === "both") && body?.voiceSampleConsent !== true) return json({ error: "VOICE_SAMPLE_REVIEW_CONSENT_REQUIRED" }, 400, cors);
        if (sampleUrl) {
          let parsed;
          try { parsed = new URL(sampleUrl); } catch { return json({ error: "INVALID_SAMPLE_URL" }, 400, cors); }
          if (parsed.protocol !== "https:" || parsed.username || parsed.password) return json({ error: "SAMPLE_URL_MUST_BE_HTTPS" }, 400, cors);
        }
        const ip = request.headers.get("CF-Connecting-IP") || "unknown";
        const recent = await env.DB.prepare("SELECT COUNT(*) AS total FROM creator_submission_attempts WHERE ip=? AND attempted_at >= datetime('now','-1 hour')").bind(ip).first();
        if (Number(recent?.total || 0) >= 3) return json({ error: "SUBMISSION_RATE_LIMIT" }, 429, cors);
        const id = crypto.randomUUID();
        const now = new Date().toISOString();
        await env.DB.prepare("INSERT INTO creator_submissions (id,type,display_name,email,contact,bio,interests,work_title,sample_url,message,rights_confirmed,profile_publication_consent,voice_sample_consent,privacy_consent,status,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?, 'pending',?)")
          .bind(id,type,displayName,email,contact,bio,interests,workTitle,sampleUrl,message,body?.rightsConfirmed === true ? 1 : 0,body?.profilePublicationConsent === true ? 1 : 0,body?.voiceSampleConsent === true ? 1 : 0,1,now).run();
        await env.DB.prepare("INSERT INTO creator_submission_attempts (ip,attempted_at) VALUES (?,datetime('now'))").bind(ip).run();
        return json({ ok: true, id, status: "pending", message: "Заявка отправлена на рассмотрение." }, 201, cors);
      }

      if (request.method === "GET" && path === "/api/authors") {
        const rows = await env.DB.prepare("SELECT slug,display_name,bio,interests,avatar_url,quote,links_json,updated_at FROM author_profiles WHERE published=1 ORDER BY display_name COLLATE NOCASE LIMIT 200").all();
        return json({ items: (rows.results || []).map(row => ({ slug: row.slug, displayName: row.display_name, bio: row.bio, interests: row.interests, avatarUrl: row.avatar_url, quote: row.quote, links: JSON.parse(row.links_json || "[]"), updatedAt: row.updated_at })) }, 200, { ...cors, "cache-control": "public, max-age=60" });
      }

      const authorProfileMatch = path.match(/^\/api\/authors\/([A-Za-z0-9_-]{1,100})$/);
      if (request.method === "GET" && authorProfileMatch) {
        const row = await env.DB.prepare("SELECT slug,display_name,bio,interests,avatar_url,quote,links_json,updated_at FROM author_profiles WHERE slug=? AND published=1").bind(authorProfileMatch[1]).first();
        if (!row) return json({ error: "AUTHOR_NOT_FOUND" }, 404, cors);
        const books = await env.DB.prepare("SELECT id,title,author,genre,description,cover_url,created_at FROM library_books WHERE published=1 AND rights_confirmed=1 AND author=? ORDER BY created_at DESC LIMIT 100").bind(row.display_name).all();
        const publications = await env.DB.prepare("SELECT id,title,excerpt,category,cover_url,author,created_at FROM publications WHERE published=1 AND status='published' AND author=? ORDER BY created_at DESC LIMIT 100").bind(row.display_name).all();
        return json({ item: { slug: row.slug, displayName: row.display_name, bio: row.bio, interests: row.interests, avatarUrl: row.avatar_url, quote: row.quote, links: JSON.parse(row.links_json || "[]"), updatedAt: row.updated_at, books: books.results || [], publications: publications.results || [] } }, 200, cors);
      }

      if (path === "/api/admin/creator-submissions" && request.method === "GET") {
        if (!(await requireAdmin(request, env))) return json({ error: "UNAUTHORIZED" }, 401, cors);
        const rows = await env.DB.prepare("SELECT * FROM creator_submissions ORDER BY CASE status WHEN 'pending' THEN 0 ELSE 1 END, created_at DESC LIMIT 300").all();
        return json({ items: (rows.results || []).map(row => ({ id: row.id, type: row.type, displayName: row.display_name, email: row.email, contact: row.contact, bio: row.bio, interests: row.interests, workTitle: row.work_title, sampleUrl: row.sample_url, message: row.message, rightsConfirmed: Boolean(row.rights_confirmed), profilePublicationConsent: Boolean(row.profile_publication_consent), voiceSampleConsent: Boolean(row.voice_sample_consent), status: row.status, adminNote: row.admin_note, createdAt: row.created_at, reviewedAt: row.reviewed_at })) }, 200, cors);
      }

      const creatorSubmissionMatch = path.match(/^\/api\/admin\/creator-submissions\/([A-Za-z0-9_-]{1,100})$/);
      if (creatorSubmissionMatch && request.method === "PATCH") {
        if (!(await requireAdmin(request, env))) return json({ error: "UNAUTHORIZED" }, 401, cors);
        const body = await readJson(request);
        const status = ["pending", "approved", "rejected"].includes(body?.status) ? body.status : "";
        if (!status) return json({ error: "INVALID_SUBMISSION_STATUS" }, 400, cors);
        const result = await env.DB.prepare("UPDATE creator_submissions SET status=?,admin_note=?,reviewed_at=? WHERE id=?")
          .bind(status, cleanString(body.adminNote, 1000), new Date().toISOString(), creatorSubmissionMatch[1]).run();
        if (!result.meta.changes) return json({ error: "SUBMISSION_NOT_FOUND" }, 404, cors);
        return json({ ok: true, status }, 200, cors);
      }

            if (path === "/api/admin/authors" && request.method === "GET") {
        if (!(await requireAdmin(request, env))) return json({ error: "UNAUTHORIZED" }, 401, cors);
        const rows = await env.DB.prepare("SELECT slug,display_name,bio,published FROM author_profiles ORDER BY display_name COLLATE NOCASE LIMIT 300").all();
        return json({ items: (rows.results || []).map(row => ({ slug: row.slug, displayName: row.display_name, bio: row.bio, published: Number(row.published) === 1 })) }, 200, cors);
      }

      if (path === "/api/admin/authors" && request.method === "POST") {
        if (!(await requireAdmin(request, env))) return json({ error: "UNAUTHORIZED" }, 401, cors);
        const body = await readJson(request);
        const displayName = cleanString(body?.displayName, 120);
        const slug = cleanString(body?.slug, 100).toLowerCase();
        if (!displayName || !/^[a-z0-9_-]{3,100}$/.test(slug)) return json({ error: "DISPLAY_NAME_AND_VALID_SLUG_REQUIRED" }, 400, cors);
        const avatarUrl = cleanString(body?.avatarUrl, 2048);
        if (avatarUrl && !/^https:\/\//i.test(avatarUrl)) return json({ error: "AVATAR_URL_MUST_BE_HTTPS" }, 400, cors);
        const links = Array.isArray(body?.links) ? body.links.filter(link => link && typeof link.label === "string" && typeof link.url === "string" && /^https:\/\//i.test(link.url)).slice(0, 8) : [];
        const now = new Date().toISOString();
        await env.DB.prepare("INSERT INTO author_profiles (slug,display_name,bio,interests,avatar_url,quote,links_json,published,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?) ON CONFLICT(slug) DO UPDATE SET display_name=excluded.display_name,bio=excluded.bio,interests=excluded.interests,avatar_url=excluded.avatar_url,quote=excluded.quote,links_json=excluded.links_json,published=excluded.published,updated_at=excluded.updated_at")
          .bind(slug,displayName,cleanString(body.bio,5000),cleanString(body.interests,1000),avatarUrl,cleanString(body.quote,500),JSON.stringify(links),body.published === true ? 1 : 0,now,now).run();
        return json({ ok: true, slug }, 201, cors);
      }

      if (request.method === "GET" && path === "/api/audiobooks") {
        const rows = await env.DB.prepare(
          "SELECT b.id,b.title,b.description,b.genre,b.author,b.narrator,b.cover_url,b.created_at,b.updated_at,b.views,COUNT(c.id) AS chapter_count,COALESCE(SUM(c.duration_seconds),0) AS duration_seconds FROM audiobooks b LEFT JOIN audiobook_chapters c ON c.audiobook_id=b.id WHERE b.published=1 AND b.rights_confirmed=1 GROUP BY b.id ORDER BY b.created_at DESC LIMIT 200"
        ).all();
        return json({ items: (rows.results || []).map((row) => ({
          id: row.id, title: row.title, description: row.description, genre: row.genre,
          author: row.author, narrator: row.narrator, coverUrl: row.cover_url,
          createdAt: row.created_at, views: Number(row.views || 0),
          chapterCount: Number(row.chapter_count || 0), durationSeconds: Number(row.duration_seconds || 0),
        })) }, 200, { ...cors, "cache-control": "public, max-age=60" });
      }

      const audioBookMatch = path.match(/^\/api\/audiobooks\/([A-Za-z0-9_-]{1,100})$/);
      if (request.method === "GET" && audioBookMatch) {
        const book = await env.DB.prepare(
          "SELECT * FROM audiobooks WHERE id=? AND published=1 AND rights_confirmed=1"
        ).bind(audioBookMatch[1]).first();
        if (!book) return json({ error: "NOT_FOUND" }, 404, cors);
        const chapters = await env.DB.prepare(
          "SELECT id,chapter_number,title,external_url,object_key,duration_seconds FROM audiobook_chapters WHERE audiobook_id=? ORDER BY chapter_number ASC"
        ).bind(audioBookMatch[1]).all();
        await env.DB.prepare("UPDATE audiobooks SET views=views+1 WHERE id=?").bind(audioBookMatch[1]).run();
        return json({ item: {
          id: book.id, title: book.title, description: book.description, genre: book.genre,
          author: book.author, narrator: book.narrator, coverUrl: book.cover_url,
          createdAt: book.created_at, views: Number(book.views || 0) + 1,
          chapters: (chapters.results || []).map((chapter) => ({
            id: chapter.id, chapterNumber: Number(chapter.chapter_number), title: chapter.title,
            externalUrl: chapter.external_url || "",
            audioUrl: chapter.object_key ? "/api/audio/" + book.id + "/" + chapter.id : "",
            durationSeconds: Number(chapter.duration_seconds || 0),
          })),
        } }, 200, cors);
      }

      if (request.method === "POST" && path === "/api/admin/audiobooks") {
        if (!(await requireAdmin(request, env))) return json({ error: "UNAUTHORIZED" }, 401, cors);
        const body = await readJson(request);
        const title = cleanString(body?.title, 200);
        if (!title || body?.rightsConfirmed !== true) return json({ error: "TITLE_AND_RIGHTS_CONFIRMATION_REQUIRED" }, 400, cors);
        const coverUrl = cleanString(body?.coverUrl, 2048);
        if (coverUrl && !/^https:\/\//i.test(coverUrl)) return json({ error: "COVER_URL_MUST_BE_HTTPS" }, 400, cors);
        const id = crypto.randomUUID();
        const now = new Date().toISOString();
        const published = 0;
        await env.DB.prepare(
          "INSERT INTO audiobooks (id,title,description,genre,author,narrator,cover_url,created_at,updated_at,published,rights_confirmed,views) VALUES (?,?,?,?,?,?,?,?,?,?,1,0)"
        ).bind(id, title, cleanString(body.description, 4000), cleanString(body.genre, 100, "Разное"), cleanString(body.author, 160), cleanString(body.narrator, 160), coverUrl, now, now, published).run();
        return json({ ok: true, id, published: Boolean(published) }, 201, cors);
      }

      const audioBookAdminMatch = path.match(/^\/api\/admin\/audiobooks\/([A-Za-z0-9_-]{1,100})$/);
      if (request.method === "PATCH" && audioBookAdminMatch) {
        if (!(await requireAdmin(request, env))) return json({ error: "UNAUTHORIZED" }, 401, cors);
        const body = await readJson(request);
        if (typeof body?.published !== "boolean") return json({ error: "PUBLISHED_FLAG_REQUIRED" }, 400, cors);
        const existing = await env.DB.prepare("SELECT id,rights_confirmed FROM audiobooks WHERE id=?").bind(audioBookAdminMatch[1]).first();
        if (!existing) return json({ error: "AUDIOBOOK_NOT_FOUND" }, 404, cors);
        if (body.published && Number(existing.rights_confirmed) !== 1) return json({ error: "RIGHTS_CONFIRMATION_REQUIRED" }, 403, cors);
        if (body.published) {
          const count = await env.DB.prepare("SELECT COUNT(*) AS total FROM audiobook_chapters WHERE audiobook_id=?").bind(audioBookAdminMatch[1]).first();
          if (Number(count?.total || 0) < 1) return json({ error: "ADD_AT_LEAST_ONE_CHAPTER_BEFORE_PUBLISHING" }, 400, cors);
        }
        await env.DB.prepare("UPDATE audiobooks SET published=?,updated_at=? WHERE id=?")
          .bind(body.published ? 1 : 0, new Date().toISOString(), audioBookAdminMatch[1]).run();
        return json({ ok: true, published: body.published }, 200, cors);
      }

      const audioChapterMatch = path.match(/^\/api\/admin\/audiobooks\/([A-Za-z0-9_-]{1,100})\/chapters$/);
      if (request.method === "POST" && audioChapterMatch) {
        if (!(await requireAdmin(request, env))) return json({ error: "UNAUTHORIZED" }, 401, cors);
        const bookId = audioChapterMatch[1];
        const book = await env.DB.prepare("SELECT id FROM audiobooks WHERE id=?").bind(bookId).first();
        if (!book) return json({ error: "AUDIOBOOK_NOT_FOUND" }, 404, cors);
        const length = Number(request.headers.get("content-length") || 0);
        if (length > 96 * 1024 * 1024) return json({ error: "AUDIO_FILE_TOO_LARGE_MAX_95_MB" }, 413, cors);
        const form = await request.formData();
        const title = cleanString(form.get("title"), 200);
        const chapterNumber = Number(form.get("chapterNumber"));
        if (!title || !Number.isInteger(chapterNumber) || chapterNumber < 1 || chapterNumber > 10000) return json({ error: "INVALID_CHAPTER_DETAILS" }, 400, cors);
        const file = form.get("file");
        const externalUrl = cleanString(form.get("externalUrl"), 2048);
        let objectKey = "", contentType = "", sizeBytes = 0, external = "";
        if (file && typeof file === "object" && "stream" in file && "size" in file) {
          if (file.size <= 0 || file.size > 95 * 1024 * 1024) return json({ error: "AUDIO_FILE_TOO_LARGE_MAX_95_MB" }, 413, cors);
          const extension = String(file.name || "").split(".").pop().toLowerCase();
          const byExtension = { mp3:"audio/mpeg", m4a:"audio/mp4", mp4:"audio/mp4", aac:"audio/aac", ogg:"audio/ogg", opus:"audio/ogg", wav:"audio/wav", webm:"audio/webm", flac:"audio/flac" };
          const rawContentType = file.type || byExtension[extension] || "";
          const aliases = { "audio/x-m4a": "audio/mp4", "audio/x-wav": "audio/wav", "audio/mp3": "audio/mpeg", "audio/x-flac": "audio/flac", "application/ogg": "audio/ogg" };
          contentType = aliases[rawContentType] || rawContentType;
          const allowedTypes = ["audio/mpeg","audio/mp4","audio/aac","audio/ogg","audio/wav","audio/webm","audio/flac"];
          if (!allowedTypes.includes(contentType)) return json({ error: "UNSUPPORTED_AUDIO_FORMAT" }, 415, cors);
          if (!env.AUDIO_BUCKET) return json({ error: "R2_AUDIO_BUCKET_NOT_CONFIGURED" }, 503, cors);
          const chapterId = crypto.randomUUID();
          objectKey = "audiobooks/" + bookId + "/" + chapterId;
          sizeBytes = Number(file.size);
          await env.AUDIO_BUCKET.put(objectKey, file.stream(), {
            httpMetadata: { contentType },
            customMetadata: { audiobookId: bookId, chapterId },
          });
          const now = new Date().toISOString();
          try {
            await env.DB.prepare("INSERT INTO audiobook_chapters (id,audiobook_id,chapter_number,title,external_url,object_key,content_type,size_bytes,duration_seconds,created_at) VALUES (?,?,?,?,?,?,?,?,0,?)")
              .bind(chapterId, bookId, chapterNumber, title, "", objectKey, contentType, sizeBytes, now).run();
          } catch (error) {
            await env.AUDIO_BUCKET.delete(objectKey);
            throw error;
          }
          await env.DB.prepare("UPDATE audiobooks SET updated_at=? WHERE id=?").bind(now, bookId).run();
          return json({ ok: true, id: chapterId, title, chapterNumber, sizeBytes }, 201, cors);
        }
        if (externalUrl) {
          let parsed;
          try { parsed = new URL(externalUrl); } catch { return json({ error: "INVALID_EXTERNAL_URL" }, 400, cors); }
          if (parsed.protocol !== "https:" || parsed.username || parsed.password) return json({ error: "EXTERNAL_URL_MUST_BE_HTTPS" }, 400, cors);
          external = parsed.toString();
        } else {
          return json({ error: "AUDIO_FILE_OR_EXTERNAL_URL_REQUIRED" }, 400, cors);
        }
        const chapterId = crypto.randomUUID();
        const now = new Date().toISOString();
        await env.DB.prepare("INSERT INTO audiobook_chapters (id,audiobook_id,chapter_number,title,external_url,object_key,content_type,size_bytes,duration_seconds,created_at) VALUES (?,?,?,?,?,'','',0,0,?)")
          .bind(chapterId, bookId, chapterNumber, title, external, now).run();
        await env.DB.prepare("UPDATE audiobooks SET updated_at=? WHERE id=?").bind(now, bookId).run();
        return json({ ok: true, id: chapterId, title, chapterNumber }, 201, cors);
      }

      const audioStreamMatch = path.match(/^\/api\/audio\/([A-Za-z0-9_-]{1,100})\/([A-Za-z0-9_-]{1,100})$/);
      if (request.method === "GET" && audioStreamMatch) {
        if (!env.AUDIO_BUCKET) return json({ error: "R2_AUDIO_BUCKET_NOT_CONFIGURED" }, 503, cors);
        const row = await env.DB.prepare(
          "SELECT c.object_key,c.content_type,c.size_bytes FROM audiobook_chapters c JOIN audiobooks b ON b.id=c.audiobook_id WHERE c.id=? AND b.id=? AND b.published=1 AND b.rights_confirmed=1"
        ).bind(audioStreamMatch[2], audioStreamMatch[1]).first();
        if (!row || !row.object_key) return json({ error: "AUDIO_NOT_FOUND" }, 404, cors);
        const total = Number(row.size_bytes || 0);
        const rangeHeader = request.headers.get("Range") || "";
        let object, status = 200, start = 0, end = Math.max(0, total - 1);
        if (rangeHeader) {
          const match = rangeHeader.match(/^bytes=(\d+)-(\d*)$/);
          if (!match || !total) return new Response(null, { status: 416, headers: { ...cors, "Content-Range": "bytes */" + total } });
          start = Number(match[1]); end = match[2] ? Math.min(Number(match[2]), total - 1) : total - 1;
          if (start > end || start >= total) return new Response(null, { status: 416, headers: { ...cors, "Content-Range": "bytes */" + total } });
          object = await env.AUDIO_BUCKET.get(row.object_key, { range: { offset: start, length: end - start + 1 } });
          status = 206;
        } else {
          object = await env.AUDIO_BUCKET.get(row.object_key);
        }
        if (!object) return json({ error: "AUDIO_NOT_FOUND" }, 404, cors);
        const headers = {
          ...cors, "Content-Type": row.content_type || "application/octet-stream",
          "Accept-Ranges": "bytes", "Cache-Control": "public, max-age=3600",
          "Content-Length": String(status === 206 ? end - start + 1 : total),
        };
        if (status === 206) headers["Content-Range"] = "bytes " + start + "-" + end + "/" + total;
        if (object.httpEtag) headers.ETag = object.httpEtag;
        if (url.searchParams.get("download") === "1") {
          headers["Content-Disposition"] = 'attachment; filename="audiobook-chapter-' + audioStreamMatch[2] + '"';
        }
        return new Response(object.body, { status, headers });
      }

      if (request.method === "GET" && path === "/api/admin/users") {
        if (!(await requireAdmin(request, env))) return json({ error: "UNAUTHORIZED" }, 401, cors);
        const rows = await env.DB.prepare(
          "SELECT u.id,u.email,u.display_name,u.status,u.created_at,COALESCE((SELECT group_concat(role, ',') FROM user_roles r WHERE r.user_id=u.id),'') AS roles FROM users u ORDER BY u.created_at DESC LIMIT 300"
        ).all();
        return json({ items: (rows.results || []).map(row => ({ id: row.id, email: row.email, displayName: row.display_name, status: row.status, roles: String(row.roles || "").split(",").filter(Boolean), createdAt: row.created_at })) }, 200, cors);
      }

      // MyBook Universe author studio: account promotion is owner-only.
      if (request.method === "POST" && path === "/api/admin/author-accounts") {
        if (!(await requireAdmin(request, env))) return json({ error: "UNAUTHORIZED" }, 401, cors);
        const body = await readJson(request);
        const userId = cleanString(body?.userId, 100);
        const authorSlug = cleanString(body?.authorSlug, 100).toLowerCase();
        if (!userId || !/^[a-z0-9_-]{3,100}$/.test(authorSlug)) return json({ error: "USER_ID_AND_AUTHOR_SLUG_REQUIRED" }, 400, cors);
        const user = await env.DB.prepare("SELECT id,status FROM users WHERE id=?").bind(userId).first();
        const profile = await env.DB.prepare("SELECT slug FROM author_profiles WHERE slug=?").bind(authorSlug).first();
        if (!user || user.status !== "active") return json({ error: "ACTIVE_USER_NOT_FOUND" }, 404, cors);
        if (!profile) return json({ error: "AUTHOR_PROFILE_NOT_FOUND" }, 404, cors);
        const now = new Date().toISOString();
        await env.DB.batch([
          env.DB.prepare("INSERT INTO user_roles (user_id,role,granted_by,granted_at) VALUES (?,'author','owner',?) ON CONFLICT(user_id,role) DO NOTHING").bind(userId, now),
          env.DB.prepare("INSERT INTO author_accounts (user_id,author_slug,linked_by,linked_at) VALUES (?,?, 'owner', ?) ON CONFLICT(user_id) DO UPDATE SET author_slug=excluded.author_slug,linked_by='owner',linked_at=excluded.linked_at").bind(userId, authorSlug, now),
        ]);
        return json({ ok: true, userId, authorSlug, role: "author" }, 200, cors);
      }

      // Authors upload their own cover, book, or audio files to the existing R2 buckets.
      if (request.method === "POST" && path === "/api/creator/uploads") {
        const identity = await creatorIdentity(request, env);
        if (!identity) return json({ error: "AUTHOR_ACCOUNT_REQUIRED" }, 403, cors);
        const length = Number(request.headers.get("content-length") || 0);
        if (length > 96 * 1024 * 1024) return json({ error: "UPLOAD_TOO_LARGE_MAX_95_MB" }, 413, cors);
        const form = await request.formData();
        const file = form.get("file");
        const purpose = cleanString(form.get("purpose"), 20) || "book";
        if (!file || typeof file !== "object" || !("stream" in file) || !("size" in file) || file.size <= 0 || file.size > 95 * 1024 * 1024) {
          return json({ error: "FILE_REQUIRED_MAX_95_MB" }, 400, cors);
        }
        const name = safeUploadName(file.name);
        const extension = name.split(".").pop().toLowerCase();
        const type = file.type || "application/octet-stream";
        const audioExt = ["mp3","m4a","aac","ogg","opus","wav","flac","webm"];
        const bookExt = ["txt","md","fb2","rtf","pdf","epub","docx","html","htm","doc","odt"];
        const imageExt = ["jpg","jpeg","png","webp","gif","avif"];
        let bucket = env.LIBRARY_BUCKET;
        if (purpose === "audio") {
          if (!(type.startsWith("audio/") || audioExt.includes(extension))) return json({ error: "AUDIO_FORMAT_REQUIRED" }, 415, cors);
          bucket = env.AUDIO_BUCKET;
        } else if (purpose === "cover") {
          if (!(type.startsWith("image/") || imageExt.includes(extension))) return json({ error: "IMAGE_FORMAT_REQUIRED" }, 415, cors);
        } else if (!(bookExt.includes(extension) || type === "application/pdf")) {
          return json({ error: "UNSUPPORTED_BOOK_FORMAT" }, 415, cors);
        }
        if (!bucket) return json({ error: "R2_BUCKET_NOT_CONFIGURED" }, 503, cors);
        const objectKey = "creator-works/" + identity.id + "/" + crypto.randomUUID() + "-" + name;
        await bucket.put(objectKey, file.stream(), {
          httpMetadata: { contentType: type },
          customMetadata: { ownerId: identity.id, purpose, originalName: String(file.name || name).slice(0, 240) },
        });
        return json({ ok: true, objectKey, bucket: purpose === "audio" ? "audio" : "library", fileName: String(file.name || name).slice(0, 240), contentType: type, fileFormat: extension, sizeBytes: file.size }, 201, cors);
      }

      if (request.method === "GET" && path === "/api/creator/works") {
        const rows = await env.DB.prepare("SELECT * FROM creator_works WHERE status='published' ORDER BY updated_at DESC LIMIT 300").all();
        return json({ items: (rows.results || []).map(row => creatorWorkApi(row, url.origin)) }, 200, { ...cors, "cache-control": "public, max-age=60" });
      }

      if (request.method === "GET" && path === "/api/author/works") {
        const identity = await creatorIdentity(request, env);
        if (!identity) return json({ error: "AUTHOR_ACCOUNT_REQUIRED" }, 403, cors);
        const rows = identity.role === "owner"
          ? await env.DB.prepare("SELECT * FROM creator_works ORDER BY updated_at DESC LIMIT 500").all()
          : await env.DB.prepare("SELECT * FROM creator_works WHERE owner_user_id=? ORDER BY updated_at DESC LIMIT 300").bind(identity.id).all();
        return json({ items: (rows.results || []).map(row => creatorWorkApi(row, url.origin)) }, 200, cors);
      }

      if (request.method === "POST" && path === "/api/author/works") {
        const identity = await creatorIdentity(request, env);
        if (!identity) return json({ error: "AUTHOR_ACCOUNT_REQUIRED" }, 403, cors);
        const body = await readJson(request);
        const title = cleanString(body?.title, 240);
        const kind = ["book","post","audio"].includes(body?.kind) ? body.kind : "book";
        const objectKey = cleanString(body?.objectKey, 500);
        const coverKey = cleanString(body?.coverKey, 500);
        const fileBucket = kind === "audio" ? env.AUDIO_BUCKET : env.LIBRARY_BUCKET;
        if (!title) return json({ error: "TITLE_REQUIRED" }, 400, cors);
        if (objectKey && !(await validateCreatorObject(fileBucket, objectKey, identity.id))) return json({ error: "FILE_NOT_OWNED_BY_AUTHOR" }, 403, cors);
        if (coverKey && !(await validateCreatorObject(env.LIBRARY_BUCKET, coverKey, identity.id))) return json({ error: "COVER_NOT_OWNED_BY_AUTHOR" }, 403, cors);
        const rightsConfirmed = body?.rightsConfirmed === true;
        const requestedStatus = ["draft","pending","published"].includes(body?.status) ? body.status : "draft";
        if (requestedStatus !== "draft" && !rightsConfirmed) return json({ error: "RIGHTS_CONFIRMATION_REQUIRED_BEFORE_SUBMISSION" }, 403, cors);
        if (requestedStatus === "published" && identity.role !== "owner") return json({ error: "OWNER_APPROVAL_REQUIRED" }, 403, cors);
        const status = identity.role === "owner" ? requestedStatus : (requestedStatus === "draft" ? "draft" : "pending");
        const id = crypto.randomUUID(), now = new Date().toISOString();
        await env.DB.prepare("INSERT INTO creator_works (id,owner_user_id,author_slug,kind,title,author_name,genre,description,body,object_key,cover_key,file_bucket,file_name,content_type,file_format,rights_confirmed,status,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
          .bind(id, identity.id, identity.slug, kind, title, cleanString(body?.author,120) || identity.name, cleanString(body?.genre,100), cleanString(body?.description,3000), cleanString(body?.body,500000), objectKey, coverKey, kind === "audio" ? "audio" : "library", cleanString(body?.fileName,240), cleanString(body?.contentType,160), cleanString(body?.fileFormat,20), rightsConfirmed ? 1 : 0, status, now, now).run();
        const row = await env.DB.prepare("SELECT * FROM creator_works WHERE id=?").bind(id).first();
        return json({ ok: true, item: creatorWorkApi(row, url.origin) }, 201, cors);
      }

      if (request.method === "GET" && path === "/api/admin/creator-works") {
        if (!(await requireAdmin(request, env))) return json({ error: "UNAUTHORIZED" }, 401, cors);
        const rows = await env.DB.prepare("SELECT * FROM creator_works ORDER BY updated_at DESC LIMIT 500").all();
        return json({ items: (rows.results || []).map(row => creatorWorkApi(row, url.origin)) }, 200, cors);
      }

      const creatorWorkMatch = path.match(/^\/api\/(?:author|creator)\/works\/([A-Za-z0-9_-]{1,100})$/);
      if (creatorWorkMatch && request.method === "GET") {
        const row = await env.DB.prepare("SELECT * FROM creator_works WHERE id=? AND status='published'").bind(creatorWorkMatch[1]).first();
        if (!row) return json({ error: "WORK_NOT_FOUND" }, 404, cors);
        await env.DB.prepare("UPDATE creator_works SET views=views+1 WHERE id=?").bind(creatorWorkMatch[1]).run();
        row.views = Number(row.views || 0) + 1;
        return json({ item: creatorWorkApi(row, url.origin) }, 200, cors);
      }
      if (creatorWorkMatch && (request.method === "PATCH" || request.method === "DELETE")) {
        const identity = await creatorIdentity(request, env);
        if (!identity) return json({ error: "AUTHOR_ACCOUNT_REQUIRED" }, 403, cors);
        const existing = await env.DB.prepare("SELECT * FROM creator_works WHERE id=?").bind(creatorWorkMatch[1]).first();
        if (!existing) return json({ error: "WORK_NOT_FOUND" }, 404, cors);
        if (identity.role !== "owner" && existing.owner_user_id !== identity.id) return json({ error: "CANNOT_EDIT_ANOTHER_AUTHORS_WORK" }, 403, cors);
        if (request.method === "DELETE") {
          await env.DB.prepare("DELETE FROM creator_work_comments WHERE work_id=?").bind(creatorWorkMatch[1]).run();
          await env.DB.prepare("DELETE FROM creator_works WHERE id=?").bind(creatorWorkMatch[1]).run();
          if (existing.object_key) await (existing.file_bucket === "audio" ? env.AUDIO_BUCKET : env.LIBRARY_BUCKET).delete(existing.object_key);
          if (existing.cover_key) await env.LIBRARY_BUCKET.delete(existing.cover_key);
          return json({ ok: true }, 200, cors);
        }
        const body = await readJson(request);
        const title = cleanString(body?.title, 240);
        if (!title) return json({ error: "TITLE_REQUIRED" }, 400, cors);
        const kind = ["book","post","audio"].includes(body?.kind) ? body.kind : existing.kind;
        const objectKey = body?.objectKey === undefined ? existing.object_key : cleanString(body.objectKey,500);
        const coverKey = body?.coverKey === undefined ? existing.cover_key : cleanString(body.coverKey,500);
        const fileBucket = kind === "audio" ? env.AUDIO_BUCKET : env.LIBRARY_BUCKET;
        if (objectKey && !(identity.role === "owner" && objectKey === existing.object_key) && !(await validateCreatorObject(fileBucket, objectKey, identity.id))) return json({ error: "FILE_NOT_OWNED_BY_AUTHOR" }, 403, cors);
        if (coverKey && !(identity.role === "owner" && coverKey === existing.cover_key) && !(await validateCreatorObject(env.LIBRARY_BUCKET, coverKey, identity.id))) return json({ error: "COVER_NOT_OWNED_BY_AUTHOR" }, 403, cors);
        const rightsConfirmed = body?.rightsConfirmed === undefined ? Number(existing.rights_confirmed) === 1 : body.rightsConfirmed === true;
        const requestedStatus = ["draft","pending","published"].includes(body?.status) ? body.status : existing.status;
        if (requestedStatus !== "draft" && !rightsConfirmed) return json({ error: "RIGHTS_CONFIRMATION_REQUIRED_BEFORE_SUBMISSION" }, 403, cors);
        if (requestedStatus === "published" && identity.role !== "owner") return json({ error: "OWNER_APPROVAL_REQUIRED" }, 403, cors);
        const status = identity.role === "owner" ? requestedStatus : (requestedStatus === "draft" ? "draft" : "pending");
        const now = new Date().toISOString();
        await env.DB.prepare("UPDATE creator_works SET kind=?,title=?,author_name=?,genre=?,description=?,body=?,object_key=?,cover_key=?,file_bucket=?,file_name=?,content_type=?,file_format=?,rights_confirmed=?,status=?,updated_at=? WHERE id=?")
          .bind(kind,title,cleanString(body?.author,120) || existing.author_name,cleanString(body?.genre,100) ?? existing.genre,cleanString(body?.description,3000) ?? existing.description,cleanString(body?.body,500000) ?? existing.body,objectKey,coverKey,kind === "audio" ? "audio" : "library",cleanString(body?.fileName,240) || existing.file_name,cleanString(body?.contentType,160) || existing.content_type,cleanString(body?.fileFormat,20) || existing.file_format,rightsConfirmed ? 1 : 0,status,now,creatorWorkMatch[1]).run();
        const row = await env.DB.prepare("SELECT * FROM creator_works WHERE id=?").bind(creatorWorkMatch[1]).first();
        if (existing.object_key && existing.object_key !== objectKey) await (existing.file_bucket === "audio" ? env.AUDIO_BUCKET : env.LIBRARY_BUCKET).delete(existing.object_key);
        if (existing.cover_key && existing.cover_key !== coverKey) await env.LIBRARY_BUCKET.delete(existing.cover_key);
        return json({ ok: true, item: creatorWorkApi(row, url.origin) }, 200, cors);
      }

      const creatorCommentsMatch = path.match(/^\/api\/creator\/works\/([A-Za-z0-9_-]{1,100})\/comments$/);
      if (creatorCommentsMatch && request.method === "GET") {
        const work = await env.DB.prepare("SELECT id FROM creator_works WHERE id=? AND status='published'").bind(creatorCommentsMatch[1]).first();
        if (!work) return json({ error: "WORK_NOT_FOUND" }, 404, cors);
        const rows = await env.DB.prepare("SELECT id,author_name AS author,body AS text,created_at AS createdAt FROM creator_work_comments WHERE work_id=? ORDER BY created_at ASC LIMIT 500").bind(creatorCommentsMatch[1]).all();
        return json({ items: rows.results || [] }, 200, cors);
      }
      if (creatorCommentsMatch && request.method === "POST") {
        const work = await env.DB.prepare("SELECT id FROM creator_works WHERE id=? AND status='published'").bind(creatorCommentsMatch[1]).first();
        if (!work) return json({ error: "WORK_NOT_FOUND" }, 404, cors);
        const body = await readJson(request);
        const text = cleanString(body?.text,3000), author = cleanString(body?.author,80) || "Читатель";
        if (!text) return json({ error: "COMMENT_REQUIRED" }, 400, cors);
        const id = crypto.randomUUID();
        await env.DB.prepare("INSERT INTO creator_work_comments (id,work_id,author_name,body,created_at) VALUES (?,?,?,?,?)")
          .bind(id,creatorCommentsMatch[1],author,text,new Date().toISOString()).run();
        return json({ ok: true, id }, 201, cors);
      }
      const deleteCreatorComment = path.match(/^\/api\/admin\/creator-work-comments\/([A-Za-z0-9_-]{1,100})$/);
      if (deleteCreatorComment && request.method === "DELETE") {
        if (!(await requireAdmin(request, env))) return json({ error: "OWNER_ONLY_COMMENT_MODERATION" }, 403, cors);
        const result = await env.DB.prepare("DELETE FROM creator_work_comments WHERE id=?").bind(deleteCreatorComment[1]).run();
        if (!result.meta.changes) return json({ error: "COMMENT_NOT_FOUND" }, 404, cors);
        return json({ ok: true }, 200, cors);
      }

      const creatorMediaMatch = path.match(/^\/api\/creator\/media\/([A-Za-z0-9_-]{1,100})\/(file|cover)$/);
      if (creatorMediaMatch && request.method === "GET") {
        const row = await env.DB.prepare("SELECT * FROM creator_works WHERE id=?").bind(creatorMediaMatch[1]).first();
        if (!row) return json({ error: "WORK_NOT_FOUND" }, 404, cors);
        if (row.status !== "published") {
          const identity = await creatorIdentity(request, env);
          if (!identity || (identity.role !== "owner" && identity.id !== row.owner_user_id)) return json({ error: "UNAUTHORIZED" }, 403, cors);
        }
        const isCover = creatorMediaMatch[2] === "cover";
        const key = isCover ? row.cover_key : row.object_key;
        if (!key) return json({ error: "FILE_NOT_FOUND" }, 404, cors);
        const bucket = !isCover && row.file_bucket === "audio" ? env.AUDIO_BUCKET : env.LIBRARY_BUCKET;
        const object = await bucket.get(key);
        if (!object) return json({ error: "FILE_NOT_FOUND" }, 404, cors);
        const total = Number(object.size || 0);
        const rangeHeader = request.headers.get("Range") || "";
        let responseObject = object, status = 200, start = 0, end = Math.max(0, total - 1);
        if (!isCover && rangeHeader) {
          const match = rangeHeader.match(/^bytes=(\d+)-(\d*)$/);
          if (!match || !total) return new Response(null, { status: 416, headers: { ...cors, "Content-Range": "bytes */" + total } });
          start = Number(match[1]); end = match[2] ? Math.min(Number(match[2]), total - 1) : total - 1;
          if (start > end || start >= total) return new Response(null, { status: 416, headers: { ...cors, "Content-Range": "bytes */" + total } });
          responseObject = await bucket.get(key, { range: { offset: start, length: end - start + 1 } });
          status = 206;
        }
        if (!responseObject) return json({ error: "FILE_NOT_FOUND" }, 404, cors);
        const headers = {
          ...cors,
          "Content-Type": isCover ? (responseObject.httpMetadata?.contentType || "application/octet-stream") : (row.content_type || "application/octet-stream"),
          "X-Content-Type-Options": "nosniff",
          "Cache-Control": row.status === "published" ? "public, max-age=3600" : "private, no-store",
        };
        if (!isCover) {
          headers["Accept-Ranges"] = "bytes";
          headers["Content-Length"] = String(status === 206 ? end - start + 1 : total);
          if (status === 206) headers["Content-Range"] = "bytes " + start + "-" + end + "/" + total;
          if (row.file_name) headers["Content-Disposition"] = "inline; filename*=UTF-8''" + encodeURIComponent(row.file_name);
        }
        if (responseObject.httpEtag) headers.ETag = responseObject.httpEtag;
        return new Response(responseObject.body, { status, headers });
      }

      

      return json({ error: "NOT_FOUND" }, 404, cors);
    } catch (error) {
      const message = error instanceof Error ? error.message : "INTERNAL_ERROR";
      if (path === "/api/auth/register") {
        console.error("Reader registration failed", {
          stage: diagnosticStage,
          errorName: error instanceof Error ? error.name : "UnknownError",
          errorMessage: message,
        });
      }
      if (message === "BODY_TOO_LARGE") return json({ error: message }, 413, cors);
      if (message === "INVALID_JSON") return json({ error: message }, 400, cors);
      if (message === "TITLE_AND_CONTENT_REQUIRED" || message === "COVER_MUST_BE_HTTPS_URL" || message === "COVER_TOO_LARGE") return json({ error: message }, 400, cors);
      console.error("API error", message);
      return json({ error: "INTERNAL_ERROR" }, 500, cors);
    }
  },
};
