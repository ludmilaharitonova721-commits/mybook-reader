import sanitizeHtml from "sanitize-html";

interface Env {
  DB: D1Database;
  ADMIN_PASSWORD: string;
  AUTH_SECRET: string;
  ALLOWED_ORIGINS?: string;
}

type PublicationInput = {
  id?: string;
  title: string;
  excerpt?: string;
  content: string;
  category?: string;
  coverUrl?: string;
  author?: string;
  published?: boolean;
};

const json = (data: unknown, status = 200, headers: HeadersInit = {}) =>
  new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...headers } });

const corsHeaders = (request: Request, env: Env): HeadersInit => {
  const origin = request.headers.get("Origin") || "";
  const allowed = (env.ALLOWED_ORIGINS || "https://ludmilaharitonova721-commits.github.io")
    .split(",").map((item) => item.trim()).filter(Boolean);
  if (!allowed.includes(origin)) return { "Vary": "Origin" };
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin",
  };
};

const b64url = (bytes: Uint8Array) => {
  let binary = "";
  bytes.forEach((byte) => { binary += String.fromCharCode(byte); });
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
};
const fromB64url = (value: string) => {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(normalized + "=".repeat((4 - normalized.length % 4) % 4));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
};
const signToken = async (payload: object, secret: string) => {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const body = b64url(new TextEncoder().encode(JSON.stringify(payload)));
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(body));
  return body + "." + b64url(new Uint8Array(signature));
};
const verifyToken = async (token: string, secret: string) => {
  const [body, signature, extra] = token.split(".");
  if (!body || !signature || extra) return false;
  try {
    const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
    const valid = await crypto.subtle.verify("HMAC", key, fromB64url(signature), new TextEncoder().encode(body));
    if (!valid) return false;
    const payload = JSON.parse(new TextDecoder().decode(fromB64url(body))) as { role?: string; exp?: number };
    return payload.role === "owner" && typeof payload.exp === "number" && payload.exp > Math.floor(Date.now() / 1000);
  } catch { return false; }
};

const cleanHtml = (value: string) => sanitizeHtml(value, {
  allowedTags: ["p", "br", "h2", "h3", "blockquote", "ul", "ol", "li", "strong", "b", "em", "i", "u", "a", "img", "figure", "figcaption", "iframe", "hr", "span"],
  allowedAttributes: {
    a: ["href", "title", "target", "rel"],
    img: ["src", "alt", "width", "height", "style"],
    iframe: ["src", "title", "allow", "allowfullscreen", "style"],
    p: ["style"], h2: ["style"], h3: ["style"], span: ["style"],
  },
  allowedSchemes: ["http", "https"],
  allowedIframeHostnames: ["www.youtube.com", "youtube.com", "player.vimeo.com"],
  transformTags: {
    a: sanitizeHtml.simpleTransform("a", { rel: "noopener noreferrer", target: "_blank" }),
  },
  disallowedTagsMode: "discard",
});

const requireOwner = async (request: Request, env: Env) => {
  const token = (request.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  return Boolean(token && await verifyToken(token, env.AUTH_SECRET));
};

const readInput = async (request: Request): Promise<PublicationInput | null> => {
  try {
    const value = await request.json() as PublicationInput;
    if (!value || typeof value !== "object") return null;
    if (typeof value.title !== "string" || !value.title.trim() || value.title.length > 240) return null;
    if (typeof value.content !== "string" || !value.content.trim() || value.content.length > 1_000_000) return null;
    return value;
  } catch { return null; }
};

const toPublic = (row: Record<string, unknown>) => ({
  id: row.id, title: row.title, excerpt: row.excerpt, content: row.content,
  category: row.category, coverUrl: row.cover_url, author: row.author,
  createdAt: row.created_at, updatedAt: row.updated_at, published: Boolean(row.published), views: Number(row.views || 0),
});

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const cors = corsHeaders(request, env);
    const method = request.method;
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, "") || "/";

    if (method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    if (request.headers.get("Origin") && new Headers(cors).get("Access-Control-Allow-Origin") !== request.headers.get("Origin")) return json({ error: "Origin not allowed" }, 403, cors);

    try {
      if (method === "GET" && path === "/health") return json({ ok: true, service: "my-book-reader-publications-api" }, 200, cors);

      if (method === "POST" && path === "/api/admin/login") {
        const body = await request.json().catch(() => null) as { password?: string } | null;
        if (!body || typeof body.password !== "string" || body.password.length > 512) return json({ error: "Invalid request" }, 400, cors);
        const clientIp = request.headers.get("CF-Connecting-IP") || "unknown";
        const attempts = await env.DB.prepare(
          "SELECT COUNT(*) AS total FROM auth_attempts WHERE ip=? AND attempted_at > datetime('now', '-15 minutes')"
        ).bind(clientIp).first<{ total: number }>();
        if (Number(attempts?.total || 0) >= 5) return json({ error: "Слишком много попыток. Попробуйте позже." }, 429, cors);
        const supplied = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(body.password));
        const expected = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(env.ADMIN_PASSWORD));
        const a = new Uint8Array(supplied), b = new Uint8Array(expected);
        let diff = 0; for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
        if (diff !== 0) {
          await env.DB.prepare("INSERT INTO auth_attempts (ip, attempted_at) VALUES (?, datetime('now'))").bind(clientIp).run();
          return json({ error: "Неверный пароль" }, 401, cors);
        }
        await env.DB.prepare("DELETE FROM auth_attempts WHERE ip=?").bind(clientIp).run();
        const token = await signToken({ role: "owner", exp: Math.floor(Date.now() / 1000) + 8 * 60 * 60 }, env.AUTH_SECRET);
        return json({ token, expiresIn: 28800 }, 200, cors);
      }

      if (method === "GET" && path === "/api/publications") {
        const result = await env.DB.prepare(
          "SELECT id,title,excerpt,content,category,cover_url,author,created_at,updated_at,published,views FROM publications WHERE published=1 ORDER BY created_at DESC LIMIT 100"
        ).all();
        return json({ items: (result.results || []).map((row) => toPublic(row as Record<string, unknown>)) }, 200, { ...cors, "Cache-Control": "public, max-age=60, s-maxage=60" });
      }

      const match = path.match(/^\/api\/publications\/([a-zA-Z0-9_-]{1,80})$/);
      if (method === "GET" && match) {
        const row = await env.DB.prepare(
          "SELECT id,title,excerpt,content,category,cover_url,author,created_at,updated_at,published,views FROM publications WHERE id=? AND published=1"
        ).bind(match[1]).first();
        if (!row) return json({ error: "Материал не найден" }, 404, cors);
        await env.DB.prepare("UPDATE publications SET views=views+1 WHERE id=?").bind(match[1]).run();
        return json({ item: toPublic(row as Record<string, unknown>) }, 200, cors);
      }

      if (path.startsWith("/api/admin/")) {
        if (!(await requireOwner(request, env))) return json({ error: "Требуется вход владельца" }, 401, cors);
        if (method === "GET" && path === "/api/admin/publications") {
          const result = await env.DB.prepare(
            "SELECT id,title,excerpt,content,category,cover_url,author,created_at,updated_at,published,views FROM publications ORDER BY updated_at DESC LIMIT 200"
          ).all();
          return json({ items: (result.results || []).map((row) => toPublic(row as Record<string, unknown>)) }, 200, cors);
        }
        if (method === "POST" && path === "/api/admin/publications") {
          const input = await readInput(request);
          if (!input) return json({ error: "Проверьте заголовок и текст (до 1 МБ)" }, 400, cors);
          const now = new Date().toISOString();
          const id = input.id && /^[a-zA-Z0-9_-]{1,80}$/.test(input.id) ? input.id : crypto.randomUUID();
          await env.DB.prepare(
            "INSERT INTO publications (id,title,excerpt,content,category,cover_url,author,created_at,updated_at,published) VALUES (?,?,?,?,?,?,?,?,?,?)"
          ).bind(id, input.title.trim(), (input.excerpt || "").slice(0, 500), cleanHtml(input.content), (input.category || "Статьи").slice(0, 80), (input.coverUrl || "").slice(0, 2000), (input.author || "Автор").slice(0, 120), now, now, input.published ? 1 : 0).run();
          return json({ ok: true, id }, 201, cors);
        }
        const adminMatch = path.match(/^\/api\/admin\/publications\/([a-zA-Z0-9_-]{1,80})$/);
        if (adminMatch && method === "PUT") {
          const input = await readInput(request);
          if (!input) return json({ error: "Проверьте заголовок и текст (до 1 МБ)" }, 400, cors);
          const now = new Date().toISOString();
          const result = await env.DB.prepare(
            "UPDATE publications SET title=?,excerpt=?,content=?,category=?,cover_url=?,author=?,updated_at=?,published=? WHERE id=?"
          ).bind(input.title.trim(), (input.excerpt || "").slice(0, 500), cleanHtml(input.content), (input.category || "Статьи").slice(0, 80), (input.coverUrl || "").slice(0, 2000), (input.author || "Автор").slice(0, 120), now, input.published ? 1 : 0, adminMatch[1]).run();
          if (!result.meta.changes) return json({ error: "Материал не найден" }, 404, cors);
          return json({ ok: true, id: adminMatch[1] }, 200, cors);
        }
        if (adminMatch && method === "DELETE") {
          const result = await env.DB.prepare("DELETE FROM publications WHERE id=?").bind(adminMatch[1]).run();
          if (!result.meta.changes) return json({ error: "Материал не найден" }, 404, cors);
          return json({ ok: true }, 200, cors);
        }
      }

      return json({ error: "Not found" }, 404, cors);
    } catch {
      return json({ error: "Внутренняя ошибка сервера" }, 500, cors);
    }
  },
};
