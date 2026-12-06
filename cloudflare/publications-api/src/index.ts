import sanitizeHtml from "sanitize-html";

interface R2ObjectBodyLike {
  body: ReadableStream;
  httpMetadata?: { contentType?: string; contentDisposition?: string; cacheControl?: string };
  size: number;
}
interface R2BucketLike {
  put(key: string, value: ReadableStream | ArrayBuffer | ArrayBufferView | string, options?: { httpMetadata?: Record<string, string>; customMetadata?: Record<string, string> }): Promise<unknown>;
  get(key: string): Promise<R2ObjectBodyLike | null>;
  head(key: string): Promise<{ customMetadata?: Record<string, string> } | null>;
  delete(key: string): Promise<void>;
}
interface Env {
  DB: D1Database;
  LIBRARY_BUCKET: R2BucketLike;
  AUDIO_BUCKET: R2BucketLike;
  ADMIN_PASSWORD: string;
  AUTH_SECRET: string;
  ALLOWED_ORIGINS?: string;
}
type Identity = { id: string; role: "owner" | "author"; name: string };
type PublicationInput = { id?: string; title: string; excerpt?: string; content: string; category?: string; coverUrl?: string; author?: string; published?: boolean };
type WorkInput = { id?: string; kind?: "book" | "post" | "audio"; title: string; authorName?: string; genre?: string; description?: string; body?: string; fileKey?: string; fileName?: string; coverKey?: string; isPublic?: boolean };

const json = (data: unknown, status = 200, headers: HeadersInit = {}) =>
  new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...headers } });

const corsHeaders = (request: Request, env: Env): HeadersInit => {
  const origin = request.headers.get("Origin") || "";
  const allowed = (env.ALLOWED_ORIGINS || "https://ludmilaharitonova721-commits.github.io")
    .split(",").map((item) => item.trim()).filter(Boolean);
  if (!allowed.includes(origin)) return { Vary: "Origin" };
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
type TokenPayload = { role?: string; sub?: string; name?: string; exp?: number };
const readToken = async (token: string, secret: string): Promise<TokenPayload | null> => {
  const [body, signature, extra] = token.split(".");
  if (!body || !signature || extra) return null;
  try {
    const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
    const valid = await crypto.subtle.verify("HMAC", key, fromB64url(signature), new TextEncoder().encode(body));
    if (!valid) return null;
    const payload = JSON.parse(new TextDecoder().decode(fromB64url(body))) as TokenPayload;
    return typeof payload.exp === "number" && payload.exp > Math.floor(Date.now() / 1000) ? payload : null;
  } catch { return null; }
};
const getIdentity = async (request: Request, env: Env): Promise<Identity | null> => {
  const token = (request.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  if (!token) return null;
  const payload = await readToken(token, env.AUTH_SECRET);
  if (!payload) return null;
  if (payload.role === "owner") return { id: "owner", role: "owner", name: "Лина" };
  if (payload.role === "author" && payload.sub) return { id: payload.sub, role: "author", name: payload.name || "Автор" };
  return null;
};
const requireOwner = async (request: Request, env: Env) => (await getIdentity(request, env))?.role === "owner";
const constantTimeEqual = (a: string, b: string) => {
  const aa = new TextEncoder().encode(a), bb = new TextEncoder().encode(b);
  let diff = aa.length ^ bb.length;
  const n = Math.max(aa.length, bb.length);
  for (let i = 0; i < n; i++) diff |= (aa[i] || 0) ^ (bb[i] || 0);
  return diff === 0;
};
const passwordHash = async (password: string, salt: string) => {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", salt: fromB64url(salt), iterations: 160000, hash: "SHA-256" }, key, 256);
  return b64url(new Uint8Array(bits));
};
const cleanHtml = (value: string) => sanitizeHtml(value, {
  allowedTags: ["p", "br", "h2", "h3", "blockquote", "ul", "ol", "li", "strong", "b", "em", "i", "u", "a", "img", "figure", "figcaption", "iframe", "hr", "span"],
  allowedAttributes: { a: ["href", "title", "target", "rel"], img: ["src", "alt", "width", "height", "style"], iframe: ["src", "title", "allow", "allowfullscreen", "style"], p: ["style"], h2: ["style"], h3: ["style"], span: ["style"] },
  allowedSchemes: ["http", "https"],
  allowedIframeHostnames: ["www.youtube.com", "youtube.com", "player.vimeo.com"],
  transformTags: { a: sanitizeHtml.simpleTransform("a", { rel: "noopener noreferrer", target: "_blank" }) },
  disallowedTagsMode: "discard",
});
const readPublication = async (request: Request): Promise<PublicationInput | null> => {
  try {
    const value = await request.json() as PublicationInput;
    if (!value || typeof value !== "object" || typeof value.title !== "string" || !value.title.trim() || value.title.length > 240) return null;
    if (typeof value.content !== "string" || !value.content.trim() || value.content.length > 1_000_000) return null;
    return value;
  } catch { return null; }
};
const readWork = async (request: Request): Promise<WorkInput | null> => {
  try {
    const value = await request.json() as WorkInput;
    if (!value || typeof value !== "object" || typeof value.title !== "string" || !value.title.trim() || value.title.length > 240) return null;
    if (value.body && value.body.length > 1_000_000) return null;
    if (value.kind && !["book", "post", "audio"].includes(value.kind)) return null;
    return value;
  } catch { return null; }
};
const toPublication = (row: Record<string, unknown>) => ({
  id: row.id, title: row.title, excerpt: row.excerpt, content: row.content, category: row.category,
  coverUrl: row.cover_url, author: row.author, createdAt: row.created_at, updatedAt: row.updated_at,
  published: Boolean(row.published), views: Number(row.views || 0),
});
const toWork = (row: Record<string, unknown>, origin: string) => {
  const media = (key: unknown) => typeof key === "string" && key ? origin + "/api/media/" + key.split("/").map(encodeURIComponent).join("/") : "";
  return {
    id: row.id, kind: row.kind, title: row.title, author: row.author_name, genre: row.genre,
    description: row.description, body: row.body, fileName: row.file_name,
    fileUrl: media(row.file_key), coverUrl: media(row.cover_key),
    createdAt: row.created_at, updatedAt: row.updated_at, isPublic: Boolean(row.is_public),
  };
};
const validKey = (key: string) => key.length < 500 && /^[a-zA-Z0-9_-]+\/[a-zA-Z0-9._-]+$/.test(key);
const safeName = (name: string) => name.normalize("NFKC").replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/^-+|-+$/g, "").slice(-100) || "upload";
const MAX_UPLOAD = 95 * 1024 * 1024;

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const cors = corsHeaders(request, env);
    const method = request.method;
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, "") || "/";
    const origin = url.origin;
    if (method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    if (request.headers.get("Origin") && new Headers(cors).get("Access-Control-Allow-Origin") !== request.headers.get("Origin")) return json({ error: "Origin not allowed" }, 403, cors);

    try {
      if (method === "GET" && path === "/health") return json({ ok: true, service: "my-book-reader-publications-api", features: ["creator-library", "comments", "r2-media"] }, 200, cors);

      if (method === "POST" && path === "/api/admin/login") {
        const body = await request.json().catch(() => null) as { password?: string } | null;
        if (!body || typeof body.password !== "string" || body.password.length > 512) return json({ error: "Invalid request" }, 400, cors);
        const clientIp = request.headers.get("CF-Connecting-IP") || "unknown";
        const attempts = await env.DB.prepare("SELECT COUNT(*) AS total FROM auth_attempts WHERE ip=? AND attempted_at > datetime('now', '-15 minutes')").bind(clientIp).first<{ total: number }>();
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
        return json({ token, expiresIn: 28800, user: { id: "owner", role: "owner", name: "Лина" } }, 200, cors);
      }

      if (method === "POST" && path === "/api/auth/register") {
        const body = await request.json().catch(() => null) as { email?: string; password?: string; name?: string } | null;
        const email = (body?.email || "").trim().toLowerCase();
        const name = (body?.name || "").trim();
        const password = body?.password || "";
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 || name.length < 2 || name.length > 80 || password.length < 10 || password.length > 256) {
          return json({ error: "Укажите имя, корректную почту и пароль от 10 символов." }, 400, cors);
        }
        const exists = await env.DB.prepare("SELECT id FROM creator_accounts WHERE email=?").bind(email).first();
        if (exists) return json({ error: "Аккаунт с такой почтой уже существует." }, 409, cors);
        const id = crypto.randomUUID(), salt = b64url(crypto.getRandomValues(new Uint8Array(16)));
        const hash = await passwordHash(password, salt);
        await env.DB.prepare("INSERT INTO creator_accounts (id,email,display_name,password_hash,password_salt,created_at) VALUES (?,?,?,?,?,?)")
          .bind(id, email, name, hash, salt, new Date().toISOString()).run();
        const token = await signToken({ sub: id, role: "author", name, exp: Math.floor(Date.now() / 1000) + 30 * 24 * 60 * 60 }, env.AUTH_SECRET);
        return json({ token, expiresIn: 2592000, user: { id, email, name, role: "author" } }, 201, cors);
      }

      if (method === "POST" && path === "/api/auth/login") {
        const body = await request.json().catch(() => null) as { email?: string; password?: string } | null;
        const email = (body?.email || "").trim().toLowerCase();
        if (!email || typeof body?.password !== "string" || body.password.length > 256) return json({ error: "Проверьте почту и пароль." }, 400, cors);
        const user = await env.DB.prepare("SELECT id,email,display_name,password_hash,password_salt FROM creator_accounts WHERE email=?").bind(email).first<{id:string;email:string;display_name:string;password_hash:string;password_salt:string}>();
        if (!user || !constantTimeEqual(await passwordHash(body.password, user.password_salt), user.password_hash)) return json({ error: "Неверная почта или пароль." }, 401, cors);
        const token = await signToken({ sub: user.id, role: "author", name: user.display_name, exp: Math.floor(Date.now() / 1000) + 30 * 24 * 60 * 60 }, env.AUTH_SECRET);
        return json({ token, expiresIn: 2592000, user: { id: user.id, email: user.email, name: user.display_name, role: "author" } }, 200, cors);
      }

      if (method === "GET" && path === "/api/auth/me") {
        const identity = await getIdentity(request, env);
        return identity ? json({ user: identity }, 200, cors) : json({ error: "Требуется вход." }, 401, cors);
      }

      if (method === "POST" && path === "/api/uploads") {
        const identity = await getIdentity(request, env);
        if (!identity) return json({ error: "Требуется вход автора или владельца." }, 401, cors);
        const form = await request.formData();
        const file = form.get("file");
        const purpose = form.get("purpose") === "audio" ? "audio" : "library";
        if (!(file instanceof File) || file.size < 1 || file.size > MAX_UPLOAD) return json({ error: "Файл пустой или превышает лимит 95 МБ." }, 400, cors);
        const name = safeName(file.name);
        const type = file.type || "application/octet-stream";
        const ext = name.split(".").pop()?.toLowerCase() || "";
        const allowedAudio = type.startsWith("audio/") || ["mp3","m4a","aac","ogg","opus","wav","flac"].includes(ext);
        const allowedImage = type.startsWith("image/") || ["jpg","jpeg","png","webp","gif","avif"].includes(ext);
        const allowedBook = ["txt","md","fb2","rtf","pdf","epub","docx","html","htm","doc","odt"].includes(ext) || type === "application/pdf";
        if (purpose === "audio" ? !allowedAudio : !(allowedImage || allowedBook)) return json({ error: "Этот тип файла не поддерживается." }, 415, cors);
        const key = identity.id + "/" + crypto.randomUUID() + "-" + name;
        const bucket = purpose === "audio" ? env.AUDIO_BUCKET : env.LIBRARY_BUCKET;
        await bucket.put(key, file.stream(), { httpMetadata: { contentType: type, cacheControl: "public, max-age=31536000, immutable" }, customMetadata: { ownerId: identity.id, originalName: file.name, purpose } });
        return json({ ok: true, key, fileName: file.name, size: file.size, contentType: type, purpose }, 201, cors);
      }

      if (method === "GET" && path === "/api/works") {
        const result = await env.DB.prepare("SELECT * FROM creator_works WHERE is_public=1 ORDER BY updated_at DESC LIMIT 200").all();
        return json({ items: (result.results || []).map((row) => toWork(row as Record<string, unknown>, origin)) }, 200, { ...cors, "Cache-Control": "public, max-age=60, s-maxage=60" });
      }
      if (method === "GET" && path === "/api/my/works") {
        const identity = await getIdentity(request, env);
        if (!identity) return json({ error: "Требуется вход." }, 401, cors);
        const result = identity.role === "owner"
          ? await env.DB.prepare("SELECT * FROM creator_works ORDER BY updated_at DESC LIMIT 300").all()
          : await env.DB.prepare("SELECT * FROM creator_works WHERE owner_id=? ORDER BY updated_at DESC LIMIT 300").bind(identity.id).all();
        return json({ items: (result.results || []).map((row) => toWork(row as Record<string, unknown>, origin)) }, 200, cors);
      }
      if (method === "POST" && path === "/api/works") {
        const identity = await getIdentity(request, env);
        if (!identity) return json({ error: "Требуется вход." }, 401, cors);
        const input = await readWork(request);
        if (!input) return json({ error: "Проверьте название и текст произведения." }, 400, cors);
        const kind = input.kind || "book", id = crypto.randomUUID(), now = new Date().toISOString();
        const fileKey = input.fileKey || "", coverKey = input.coverKey || "";
        for (const key of [fileKey, coverKey].filter(Boolean)) {
          if (!validKey(key)) return json({ error: "Некорректный ключ файла." }, 400, cors);
          const bucket = kind === "audio" && key === fileKey ? env.AUDIO_BUCKET : env.LIBRARY_BUCKET;
          const obj = await bucket.head(key);
          if (!obj || obj.customMetadata?.ownerId !== identity.id) return json({ error: "Файл не принадлежит текущему аккаунту." }, 403, cors);
        }
        await env.DB.prepare("INSERT INTO creator_works (id,owner_id,kind,title,author_name,genre,description,body,file_key,file_name,cover_key,is_public,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
          .bind(id, identity.id, kind, input.title.trim(), (input.authorName || identity.name).slice(0,120), (input.genre || "").slice(0,80), (input.description || "").slice(0,2000), kind === "post" ? cleanHtml(input.body || "") : (input.body || ""), fileKey, (input.fileName || "").slice(0,240), coverKey, input.isPublic ? 1 : 0, now, now).run();
        const row = await env.DB.prepare("SELECT * FROM creator_works WHERE id=?").bind(id).first<Record<string, unknown>>();
        return json({ ok: true, item: row ? toWork(row, origin) : null }, 201, cors);
      }

      const workMatch = path.match(/^\/api\/works\/([a-zA-Z0-9_-]{1,80})$/);
      if (workMatch && method === "GET") {
        const row = await env.DB.prepare("SELECT * FROM creator_works WHERE id=? AND is_public=1").bind(workMatch[1]).first<Record<string, unknown>>();
        if (!row) return json({ error: "Материал не найден." }, 404, cors);
        return json({ item: toWork(row, origin) }, 200, cors);
      }
      if (workMatch && (method === "PUT" || method === "DELETE")) {
        const identity = await getIdentity(request, env);
        if (!identity) return json({ error: "Требуется вход." }, 401, cors);
        const row = await env.DB.prepare("SELECT * FROM creator_works WHERE id=?").bind(workMatch[1]).first<Record<string, unknown>>();
        if (!row) return json({ error: "Материал не найден." }, 404, cors);
        if (identity.role !== "owner" && row.owner_id !== identity.id) return json({ error: "Можно менять только своё произведение." }, 403, cors);
        if (method === "DELETE") {
          await env.DB.prepare("DELETE FROM creator_comments WHERE work_id=?").bind(workMatch[1]).run();
          await env.DB.prepare("DELETE FROM creator_works WHERE id=?").bind(workMatch[1]).run();
          const kind = row.kind;
          if (typeof row.file_key === "string" && row.file_key) await (kind === "audio" ? env.AUDIO_BUCKET : env.LIBRARY_BUCKET).delete(row.file_key);
          if (typeof row.cover_key === "string" && row.cover_key) await env.LIBRARY_BUCKET.delete(row.cover_key);
          return json({ ok: true }, 200, cors);
        }
        const input = await readWork(request);
        if (!input) return json({ error: "Проверьте название и текст произведения." }, 400, cors);
        const kind = input.kind || row.kind as "book" | "post" | "audio";
        const fileKey = input.fileKey === undefined ? String(row.file_key || "") : input.fileKey;
        const coverKey = input.coverKey === undefined ? String(row.cover_key || "") : input.coverKey;
        for (const key of [fileKey, coverKey].filter(Boolean)) {
          if (!validKey(key)) return json({ error: "Некорректный ключ файла." }, 400, cors);
          const bucket = kind === "audio" && key === fileKey ? env.AUDIO_BUCKET : env.LIBRARY_BUCKET;
          const obj = await bucket.head(key);
          if (!obj || (identity.role !== "owner" && obj.customMetadata?.ownerId !== identity.id)) return json({ error: "Файл недоступен для этого аккаунта." }, 403, cors);
        }
        await env.DB.prepare("UPDATE creator_works SET kind=?,title=?,author_name=?,genre=?,description=?,body=?,file_key=?,file_name=?,cover_key=?,is_public=?,updated_at=? WHERE id=?")
          .bind(kind, input.title.trim(), (input.authorName || String(row.author_name)).slice(0,120), (input.genre ?? row.genre ?? "").toString().slice(0,80), (input.description ?? row.description ?? "").toString().slice(0,2000), kind === "post" ? cleanHtml(input.body || "") : (input.body ?? row.body ?? ""), fileKey, (input.fileName ?? row.file_name ?? "").toString().slice(0,240), coverKey, input.isPublic === undefined ? Number(row.is_public) : input.isPublic ? 1 : 0, new Date().toISOString(), workMatch[1]).run();
        const updated = await env.DB.prepare("SELECT * FROM creator_works WHERE id=?").bind(workMatch[1]).first<Record<string, unknown>>();
        return json({ ok: true, item: updated ? toWork(updated, origin) : null }, 200, cors);
      }

      const commentsMatch = path.match(/^\/api\/works\/([a-zA-Z0-9_-]{1,80})\/comments$/);
      if (commentsMatch && method === "GET") {
        const work = await env.DB.prepare("SELECT id FROM creator_works WHERE id=? AND is_public=1").bind(commentsMatch[1]).first();
        if (!work) return json({ error: "Материал не найден." }, 404, cors);
        const result = await env.DB.prepare("SELECT id,author_name AS author,body AS text,created_at AS createdAt FROM creator_comments WHERE work_id=? ORDER BY created_at ASC LIMIT 500").bind(commentsMatch[1]).all();
        return json({ items: result.results || [] }, 200, cors);
      }
      if (commentsMatch && method === "POST") {
        const work = await env.DB.prepare("SELECT id FROM creator_works WHERE id=? AND is_public=1").bind(commentsMatch[1]).first();
        if (!work) return json({ error: "Материал не найден." }, 404, cors);
        const body = await request.json().catch(() => null) as { author?: string; text?: string } | null;
        const author = (body?.author || "Читатель").trim().slice(0,80), text = (body?.text || "").trim();
        if (!text || text.length > 3000) return json({ error: "Комментарий должен содержать от 1 до 3000 символов." }, 400, cors);
        const id = crypto.randomUUID();
        await env.DB.prepare("INSERT INTO creator_comments (id,work_id,author_name,body,created_at) VALUES (?,?,?,?,?)").bind(id, commentsMatch[1], author || "Читатель", text, new Date().toISOString()).run();
        return json({ ok: true, id }, 201, cors);
      }
      const commentMatch = path.match(/^\/api\/comments\/([a-zA-Z0-9_-]{1,80})$/);
      if (commentMatch && method === "DELETE") {
        if (!(await requireOwner(request, env))) return json({ error: "Удалять комментарии может только владелец портала." }, 403, cors);
        const result = await env.DB.prepare("DELETE FROM creator_comments WHERE id=?").bind(commentMatch[1]).run();
        if (!result.meta.changes) return json({ error: "Комментарий не найден." }, 404, cors);
        return json({ ok: true }, 200, cors);
      }

      const mediaMatch = path.match(/^\/api\/media\/(.+)$/);
      if (mediaMatch && method === "GET") {
        const key = mediaMatch[1].split("/").map((part) => decodeURIComponent(part)).join("/");
        if (!validKey(key)) return json({ error: "Файл не найден." }, 404, cors);
        const row = await env.DB.prepare("SELECT owner_id,kind,is_public,file_key,cover_key FROM creator_works WHERE file_key=? OR cover_key=? LIMIT 1").bind(key,key).first<{owner_id:string;kind:string;is_public:number;file_key:string;cover_key:string}>();
        if (!row) return json({ error: "Файл не найден." }, 404, cors);
        if (!row.is_public) {
          const identity = await getIdentity(request, env);
          if (!identity || (identity.role !== "owner" && identity.id !== row.owner_id)) return json({ error: "Нет доступа к файлу." }, 403, cors);
        }
        const isAudio = row.kind === "audio" && row.file_key === key;
        const object = await (isAudio ? env.AUDIO_BUCKET : env.LIBRARY_BUCKET).get(key);
        if (!object) return json({ error: "Файл не найден." }, 404, cors);
        const headers = new Headers(cors);
        headers.set("Cache-Control", "public, max-age=3600");
        headers.set("Content-Type", object.httpMetadata?.contentType || "application/octet-stream");
        headers.set("X-Content-Type-Options", "nosniff");
        return new Response(object.body, { status: 200, headers });
      }

      if (method === "GET" && path === "/api/publications") {
        const result = await env.DB.prepare("SELECT id,title,excerpt,content,category,cover_url,author,created_at,updated_at,published,views FROM publications WHERE published=1 ORDER BY created_at DESC LIMIT 100").all();
        return json({ items: (result.results || []).map((row) => toPublication(row as Record<string, unknown>)) }, 200, { ...cors, "Cache-Control": "public, max-age=60, s-maxage=60" });
      }
      const publicationMatch = path.match(/^\/api\/publications\/([a-zA-Z0-9_-]{1,80})$/);
      if (method === "GET" && publicationMatch) {
        const row = await env.DB.prepare("SELECT id,title,excerpt,content,category,cover_url,author,created_at,updated_at,published,views FROM publications WHERE id=? AND published=1").bind(publicationMatch[1]).first();
        if (!row) return json({ error: "Материал не найден" }, 404, cors);
        await env.DB.prepare("UPDATE publications SET views=views+1 WHERE id=?").bind(publicationMatch[1]).run();
        return json({ item: toPublication(row as Record<string, unknown>) }, 200, cors);
      }

      if (path.startsWith("/api/admin/")) {
        if (!(await requireOwner(request, env))) return json({ error: "Требуется вход владельца" }, 401, cors);
        if (method === "GET" && path === "/api/admin/publications") {
          const result = await env.DB.prepare("SELECT id,title,excerpt,content,category,cover_url,author,created_at,updated_at,published,views FROM publications ORDER BY updated_at DESC LIMIT 200").all();
          return json({ items: (result.results || []).map((row) => toPublication(row as Record<string, unknown>)) }, 200, cors);
        }
        if (method === "POST" && path === "/api/admin/publications") {
          const input = await readPublication(request);
          if (!input) return json({ error: "Проверьте заголовок и текст (до 1 МБ)" }, 400, cors);
          const now = new Date().toISOString(), id = input.id && /^[a-zA-Z0-9_-]{1,80}$/.test(input.id) ? input.id : crypto.randomUUID();
          await env.DB.prepare("INSERT INTO publications (id,title,excerpt,content,category,cover_url,author,created_at,updated_at,published) VALUES (?,?,?,?,?,?,?,?,?,?)")
            .bind(id, input.title.trim(), (input.excerpt || "").slice(0,500), cleanHtml(input.content), (input.category || "Статьи").slice(0,80), (input.coverUrl || "").slice(0,2000), (input.author || "Автор").slice(0,120), now, now, input.published ? 1 : 0).run();
          return json({ ok: true, id }, 201, cors);
        }
        const adminMatch = path.match(/^\/api\/admin\/publications\/([a-zA-Z0-9_-]{1,80})$/);
        if (adminMatch && method === "PUT") {
          const input = await readPublication(request);
          if (!input) return json({ error: "Проверьте заголовок и текст (до 1 МБ)" }, 400, cors);
          const now = new Date().toISOString();
          const result = await env.DB.prepare("UPDATE publications SET title=?,excerpt=?,content=?,category=?,cover_url=?,author=?,updated_at=?,published=? WHERE id=?")
            .bind(input.title.trim(), (input.excerpt || "").slice(0,500), cleanHtml(input.content), (input.category || "Статьи").slice(0,80), (input.coverUrl || "").slice(0,2000), (input.author || "Автор").slice(0,120), now, input.published ? 1 : 0, adminMatch[1]).run();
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
    } catch (error) {
      console.error("Worker request failed", error);
      return json({ error: "Внутренняя ошибка сервера" }, 500, cors);
    }
  },
};
