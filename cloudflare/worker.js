const ALLOWED_ORIGIN = "https://ludmilaharitonova721-commits.github.io";
const MAX_BODY = 900_000;
const SESSION_TTL_SECONDS = 8 * 60 * 60;

const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers },
  });

function corsHeaders(request) {
  const origin = request.headers.get("Origin");
  if (origin !== ALLOWED_ORIGIN) return {};
  return {
    "access-control-allow-origin": ALLOWED_ORIGIN,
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

export default {
  async fetch(request, env) {
    const cors = corsHeaders(request);
    const origin = request.headers.get("Origin");
    if (request.method === "OPTIONS") {
      if (origin !== ALLOWED_ORIGIN) return new Response(null, { status: 403 });
      return new Response(null, { status: 204, headers: cors });
    }
    if (origin && origin !== ALLOWED_ORIGIN) return json({ error: "ORIGIN_NOT_ALLOWED" }, 403);
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/$/, "") || "/";

    try {
      if (request.method === "GET" && (path === "/" || path === "/health")) {
        return json({ ok: true, service: "my-book-reader-api", version: 1 }, 200, cors);
      }
      if (!env.DB) return json({ error: "DATABASE_BINDING_MISSING" }, 500, cors);

      if (request.method === "POST" && path === "/api/auth/login") {
        if (!env.ADMIN_PASSWORD || !env.SESSION_SECRET) return json({ error: "AUTH_NOT_CONFIGURED" }, 503, cors);
        await env.DB.prepare("CREATE TABLE IF NOT EXISTS auth_attempts (id INTEGER PRIMARY KEY AUTOINCREMENT, ip TEXT NOT NULL, attempted_at TEXT NOT NULL)").run();
        const ip = request.headers.get("CF-Connecting-IP") || "unknown";
        if (await isRateLimited(env.DB, ip)) return json({ error: "TOO_MANY_ATTEMPTS" }, 429, cors);
        const body = await readJson(request);
        const valid = safeEqual(String(body?.password || ""), env.ADMIN_PASSWORD);
        await recordAttempt(env.DB, ip);
        if (!valid) return json({ error: "INVALID_CREDENTIALS" }, 401, cors);
        const token = await issueToken(env.SESSION_SECRET);
        return json({ token, expiresIn: SESSION_TTL_SECONDS }, 200, cors);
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
          const match = rangeHeader.match(/^bytes=(\\d+)-(\\d*)$/);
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
          headers["Content-Disposition"] = 'attachment; filename="audiobook-chapter-' + audioChapterMatch[2] + '"';
        }
        return new Response(object.body, { status, headers });
      }

      return json({ error: "NOT_FOUND" }, 404, cors);
    } catch (error) {
      const message = error instanceof Error ? error.message : "INTERNAL_ERROR";
      if (message === "BODY_TOO_LARGE") return json({ error: message }, 413, cors);
      if (message === "INVALID_JSON") return json({ error: message }, 400, cors);
      if (message === "TITLE_AND_CONTENT_REQUIRED" || message === "COVER_MUST_BE_HTTPS_URL" || message === "COVER_TOO_LARGE") return json({ error: message }, 400, cors);
      console.error("API error", message);
      return json({ error: "INTERNAL_ERROR" }, 500, cors);
    }
  },
};
