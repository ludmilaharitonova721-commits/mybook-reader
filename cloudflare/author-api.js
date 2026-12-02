const SESSION_TTL_SECONDS = 8 * 60 * 60;
const PASSWORD_ITERATIONS = 310000;
const encoder = new TextEncoder();

const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), {
  status,
  headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers },
});
const clean = (value, max = 500) => typeof value === "string" ? value.trim().slice(0, max) : "";
const b64url = (bytes) => {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
};
const fromB64url = (value) => {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(normalized + "=".repeat((4 - normalized.length % 4) % 4)), (char) => char.charCodeAt(0));
};
const sign = async (value, secret) => {
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64url(new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(value))));
};
const issueAuthorToken = async (authorId, secret) => {
  const payload = b64url(encoder.encode(JSON.stringify({
    sub: "author", authorId, exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS,
  })));
  return payload + "." + await sign(payload, secret);
};
const readAuthorSession = async (request, secret) => {
  const token = (request.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  const [payload, signature, extra] = token.split(".");
  if (!payload || !signature || extra || !secret) return null;
  try {
    const expected = await sign(payload, secret);
    const a = encoder.encode(expected), b = encoder.encode(signature);
    if (a.length !== b.length || !a.every((value, index) => value === b[index])) return null;
    const data = JSON.parse(new TextDecoder().decode(fromB64url(payload)));
    if (data.sub !== "author" || !data.authorId || Number(data.exp) <= Math.floor(Date.now() / 1000)) return null;
    return { authorId: String(data.authorId) };
  } catch { return null; }
};
const hashPassword = async (password, salt) => {
  const key = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: PASSWORD_ITERATIONS }, key, 256);
  return b64url(new Uint8Array(bits));
};
const makeSalt = () => crypto.getRandomValues(new Uint8Array(16));
const safeHtml = (html) => {
  let value = String(html || "").slice(0, 500000)
    .replace(/<(script|style|object|embed|form|svg|math|iframe)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, "")
    .replace(/<(script|style|object|embed|form|svg|math|iframe)\b[^>]*\/?\s*>/gi, "");
  const allowed = new Set(["p","br","h2","h3","blockquote","ul","ol","li","strong","b","em","i","u","a","img","figure","figcaption","hr","span"]);
  value = value.replace(/<\/?([a-z0-9-]+)\b([^>]*)>/gi, (tag, rawName, rawAttrs) => {
    const name = String(rawName).toLowerCase();
    if (!allowed.has(name)) return "";
    const closing = /^<\//.test(tag);
    if (closing) return ["br","img","hr"].includes(name) ? "" : "</" + name + ">";
    if (["br","img","hr"].includes(name)) {
      if (name === "img") {
        const src = String(rawAttrs).match(/\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
        const alt = String(rawAttrs).match(/\balt\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
        const url = clean(src?.[1] || src?.[2] || src?.[3], 2048);
        if (!/^https:\/\//i.test(url)) return "";
        const description = clean(alt?.[1] || alt?.[2] || alt?.[3], 300).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
        return '<img src="' + url.replace(/&/g, "&amp;").replace(/"/g, "&quot;") + '" alt="' + description + '" loading="lazy">';
      }
      return "<" + name + ">";
    }
    if (name === "a") {
      const href = String(rawAttrs).match(/\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
      const url = clean(href?.[1] || href?.[2] || href?.[3], 2048);
      if (/^https?:\/\//i.test(url)) return '<a href="' + url.replace(/&/g, "&amp;").replace(/"/g, "&quot;") + '" target="_blank" rel="noopener noreferrer">';
    }
    return "<" + name + ">";
  });
  return value;
};
const toPublication = (row) => ({
  id: row.id, title: row.title, excerpt: row.excerpt, content: row.content,
  category: row.category, subcategory: row.subcategory || "", coverUrl: row.cover_url || "",
  author: row.author, authorId: row.author_id || null, authorSignature: row.author_signature || "",
  createdAt: row.created_at, updatedAt: row.updated_at,
  published: Number(row.published) === 1, status: row.status || (Number(row.published) === 1 ? "published" : "draft"),
  views: Number(row.views || 0),
});
const publicationFields = (body) => {
  const title = clean(body?.title, 180);
  const content = safeHtml(body?.content);
  if (!title || !content.replace(/<[^>]*>/g, "").trim()) throw new Error("TITLE_AND_CONTENT_REQUIRED");
  const coverUrl = clean(body?.coverUrl, 2048);
  if (coverUrl && !/^https:\/\//i.test(coverUrl)) throw new Error("COVER_MUST_BE_HTTPS_URL");
  return {
    title, excerpt: clean(body?.excerpt, 320), content,
    category: clean(body?.category, 80) || "Статьи",
    subcategory: clean(body?.subcategory, 100), coverUrl,
    authorSignature: clean(body?.authorSignature, 40),
    seoTitle: clean(body?.seoTitle, 180), metaDescription: clean(body?.metaDescription, 320),
  };
};
const profileFromRow = (row) => ({
  id: row.id, displayName: row.display_name, email: row.email, bio: row.bio || "",
  avatarUrl: row.avatar_url || "", createdAt: row.created_at,
});

export async function handleAuthorApi(request, env, cors) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, "") || "/";
  const method = request.method;
  const session = await readAuthorSession(request, env.SESSION_SECRET);
  const requireSession = () => session || null;

  if (method === "POST" && path === "/api/auth/register") {
    if (!env.SESSION_SECRET) return json({ error: "Регистрация временно недоступна: не настроен секрет сессии." }, 503, cors);
    const body = await request.json().catch(() => null);
    const displayName = clean(body?.displayName, 80);
    const email = clean(body?.email, 254).toLowerCase();
    const password = typeof body?.password === "string" ? body.password : "";
    if (displayName.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 10 || password.length > 128) {
      return json({ error: "Проверьте имя, email и пароль (не менее 10 символов)." }, 400, cors);
    }
    await env.DB.prepare("CREATE TABLE IF NOT EXISTS auth_attempts (id INTEGER PRIMARY KEY AUTOINCREMENT, ip TEXT NOT NULL, attempted_at TEXT NOT NULL)").run();
    const registrationIp = request.headers.get("CF-Connecting-IP") || "unknown";
    const registrations = await env.DB.prepare("SELECT COUNT(*) AS total FROM auth_attempts WHERE ip=? AND attempted_at >= datetime('now', '-1 hour')").bind(registrationIp).first();
    if (Number(registrations?.total || 0) >= 5) return json({ error: "Слишком много попыток регистрации. Попробуйте позже." }, 429, cors);
    await env.DB.prepare("INSERT INTO auth_attempts (ip, attempted_at) VALUES (?, datetime('now'))").bind(registrationIp).run();
    const existing = await env.DB.prepare("SELECT id FROM authors WHERE email=? COLLATE NOCASE").bind(email).first();
    if (existing) return json({ error: "Этот email уже зарегистрирован." }, 409, cors);
    const id = crypto.randomUUID();
    const salt = makeSalt();
    const passwordHash = await hashPassword(password, salt);
    const now = new Date().toISOString();
    await env.DB.prepare("INSERT INTO authors (id,email,password_hash,password_salt,password_iterations,display_name,bio,avatar_url,status,created_at,updated_at) VALUES (?,?,?,?,?,?, '', '', 'active', ?,?)")
      .bind(id, email, passwordHash, b64url(salt), PASSWORD_ITERATIONS, displayName, now, now).run();
    const token = await issueAuthorToken(id, env.SESSION_SECRET);
    return json({ token, expiresIn: SESSION_TTL_SECONDS, user: { id, displayName, email, role: "author" } }, 201, cors);
  }

  if (method === "POST" && path === "/api/auth/author-login") {
    const body = await request.json().catch(() => null);
    const email = clean(body?.email, 254).toLowerCase();
    const password = typeof body?.password === "string" ? body.password : "";
    if (!email || !password || password.length > 128) return json({ error: "Укажите email и пароль." }, 400, cors);
    await env.DB.prepare("CREATE TABLE IF NOT EXISTS auth_attempts (id INTEGER PRIMARY KEY AUTOINCREMENT, ip TEXT NOT NULL, attempted_at TEXT NOT NULL)").run();
    const ip = request.headers.get("CF-Connecting-IP") || "unknown";
    const attempts = await env.DB.prepare("SELECT COUNT(*) AS total FROM auth_attempts WHERE ip=? AND attempted_at >= datetime('now', '-15 minutes')").bind(ip).first();
    if (Number(attempts?.total || 0) >= 10) return json({ error: "Слишком много попыток. Попробуйте через 15 минут." }, 429, cors);
    const row = await env.DB.prepare("SELECT * FROM authors WHERE email=? COLLATE NOCASE AND status='active'").bind(email).first();
    let valid = false;
    if (row) {
      const actual = await hashPassword(password, fromB64url(row.password_salt));
      valid = actual === row.password_hash;
    }
    if (!valid) {
      await env.DB.prepare("INSERT INTO auth_attempts (ip, attempted_at) VALUES (?, datetime('now'))").bind(ip).run();
      return json({ error: "Неверный email или пароль." }, 401, cors);
    }
    await env.DB.prepare("DELETE FROM auth_attempts WHERE ip=?").bind(ip).run();
    const token = await issueAuthorToken(row.id, env.SESSION_SECRET);
    return json({ token, expiresIn: SESSION_TTL_SECONDS, user: { id: row.id, displayName: row.display_name, email: row.email, role: "author" } }, 200, cors);
  }

  if (method === "GET" && path === "/api/community/stats") {
    const [authors, works, views, firstAuthor] = await Promise.all([
      env.DB.prepare("SELECT COUNT(*) AS total FROM authors WHERE status='active'").first(),
      env.DB.prepare("SELECT COUNT(*) AS total FROM publications WHERE published=1 AND status='published'").first(),
      env.DB.prepare("SELECT COALESCE(SUM(views),0) AS total FROM publications WHERE published=1 AND status='published'").first(),
      env.DB.prepare("SELECT MIN(created_at) AS first_date FROM authors WHERE status='active'").first(),
    ]);
    const firstDate = firstAuthor?.first_date ? new Date(firstAuthor.first_date).getTime() : Date.now();
    const daysTogether = Math.max(0, Math.floor((Date.now() - firstDate) / 86400000));
    return json({ daysTogether, authors: Number(authors?.total || 0), works: Number(works?.total || 0), views: Number(views?.total || 0) }, 200, cors);
  }

  if (method === "GET" && path === "/api/authors") {
    const rows = await env.DB.prepare("SELECT a.id,a.display_name,a.bio,a.avatar_url,a.created_at,COUNT(p.id) AS works_count,COALESCE(SUM(p.views),0) AS views_count FROM authors a LEFT JOIN publications p ON p.author_id=a.id AND p.published=1 AND p.status='published' WHERE a.status='active' GROUP BY a.id ORDER BY a.created_at DESC LIMIT 100").all();
    return json({ items: (rows.results || []).map((row) => ({ id: row.id, displayName: row.display_name, bio: row.bio || "", avatarUrl: row.avatar_url || "", works: Number(row.works_count || 0), views: Number(row.views_count || 0) })) }, 200, cors);
  }

  const publicAuthorMatch = path.match(/^\/api\/authors\/([A-Za-z0-9_-]{1,100})$/);
  if (method === "GET" && publicAuthorMatch) {
    const row = await env.DB.prepare("SELECT id,display_name,bio,avatar_url,created_at FROM authors WHERE id=? AND status='active'").bind(publicAuthorMatch[1]).first();
    if (!row) return json({ error: "Автор не найден." }, 404, cors);
    const works = await env.DB.prepare("SELECT * FROM publications WHERE author_id=? AND published=1 AND status='published' ORDER BY created_at DESC LIMIT 200").bind(row.id).all();
    const stats = await env.DB.prepare("SELECT COUNT(*) AS works,COALESCE(SUM(views),0) AS views FROM publications WHERE author_id=? AND published=1 AND status='published'").bind(row.id).first();
    return json({ author: { ...profileFromRow({ ...row, email: "" }), email: undefined }, works: (works.results || []).map(toPublication), stats: { works: Number(stats?.works || 0), views: Number(stats?.views || 0) } }, 200, cors);
  }

  if (method === "GET" && path === "/api/author/me") {
    if (!requireSession()) return json({ error: "Требуется вход автора." }, 401, cors);
    const row = await env.DB.prepare("SELECT id,email,display_name,bio,avatar_url,created_at FROM authors WHERE id=? AND status='active'").bind(session.authorId).first();
    if (!row) return json({ error: "Аккаунт автора не найден." }, 404, cors);
    const [stats, likes, comments] = await Promise.all([
      env.DB.prepare("SELECT COUNT(*) AS total, SUM(CASE WHEN status='published' AND published=1 THEN 1 ELSE 0 END) AS published, SUM(CASE WHEN status='draft' THEN 1 ELSE 0 END) AS drafts, SUM(CASE WHEN status='pending' THEN 1 ELSE 0 END) AS pending, COALESCE(SUM(views),0) AS views FROM publications WHERE author_id=?").bind(session.authorId).first(),
      env.DB.prepare("SELECT COUNT(*) AS total FROM publication_likes l JOIN publications p ON p.id=l.publication_id WHERE p.author_id=?").bind(session.authorId).first(),
      env.DB.prepare("SELECT COUNT(*) AS total FROM publication_comments c JOIN publications p ON p.id=c.publication_id WHERE p.author_id=? AND c.status='visible'").bind(session.authorId).first(),
    ]);
    return json({ user: profileFromRow(row), stats: { total: Number(stats?.total || 0), published: Number(stats?.published || 0), drafts: Number(stats?.drafts || 0), pending: Number(stats?.pending || 0), views: Number(stats?.views || 0), likes: Number(likes?.total || 0), comments: Number(comments?.total || 0) } }, 200, cors);
  }

  if (method === "PATCH" && path === "/api/author/me") {
    if (!requireSession()) return json({ error: "Требуется вход автора." }, 401, cors);
    const body = await request.json().catch(() => null);
    const displayName = clean(body?.displayName, 80);
    const bio = clean(body?.bio, 2000);
    const avatarUrl = clean(body?.avatarUrl, 2048);
    if (displayName.length < 2 || (avatarUrl && !/^https:\/\//i.test(avatarUrl))) return json({ error: "Проверьте имя и ссылку на аватар." }, 400, cors);
    await env.DB.prepare("UPDATE authors SET display_name=?,bio=?,avatar_url=?,updated_at=? WHERE id=?").bind(displayName, bio, avatarUrl, new Date().toISOString(), session.authorId).run();
    await env.DB.prepare("UPDATE publications SET author=? WHERE author_id=?").bind(displayName, session.authorId).run();
    return json({ ok: true }, 200, cors);
  }

  if (method === "GET" && path === "/api/author/publications") {
    if (!requireSession()) return json({ error: "Требуется вход автора." }, 401, cors);
    const rows = await env.DB.prepare("SELECT * FROM publications WHERE author_id=? ORDER BY updated_at DESC LIMIT 300").bind(session.authorId).all();
    return json({ items: (rows.results || []).map(toPublication) }, 200, cors);
  }

  if (method === "GET" && path === "/api/author/comments") {
    if (!requireSession()) return json({ error: "Требуется вход автора." }, 401, cors);
    const rows = await env.DB.prepare("SELECT c.id,c.publication_id,c.body,c.created_at,p.title AS publication_title,a.display_name AS reader_name FROM publication_comments c JOIN publications p ON p.id=c.publication_id JOIN authors a ON a.id=c.author_id WHERE p.author_id=? AND c.status='visible' ORDER BY c.created_at DESC LIMIT 300").bind(session.authorId).all();
    return json({ items: rows.results || [] }, 200, cors);
  }

  if (method === "POST" && path === "/api/author/publications") {
    if (!requireSession()) return json({ error: "Требуется вход автора." }, 401, cors);
    const body = await request.json().catch(() => null);
    try {
      const fields = publicationFields(body);
      const status = ["draft","pending"].includes(body?.status) ? body.status : "draft";
      const id = crypto.randomUUID(), now = new Date().toISOString();
      const author = await env.DB.prepare("SELECT display_name FROM authors WHERE id=? AND status='active'").bind(session.authorId).first();
      if (!author) return json({ error: "Аккаунт автора не найден." }, 404, cors);
      await env.DB.prepare("INSERT INTO publications (id,title,excerpt,content,category,cover_url,author,created_at,updated_at,published,views,subcategory,author_signature,seo_title,meta_description,status,author_id) VALUES (?,?,?,?,?,?,?,?,?,?,0,?,?,?,?,?,?)")
        .bind(id, fields.title, fields.excerpt, fields.content, fields.category, fields.coverUrl, author.display_name, now, now, 0, fields.subcategory, fields.authorSignature, fields.seoTitle, fields.metaDescription, status, session.authorId).run();
      return json({ item: { id, title: fields.title, excerpt: fields.excerpt, content: fields.content, category: fields.category, coverUrl: fields.coverUrl, author: author.display_name, authorId: session.authorId, createdAt: now, updatedAt: now, published: false, status, views: 0 } }, 201, cors);
    } catch (error) { return json({ error: error.message || "Не удалось сохранить публикацию." }, 400, cors); }
  }

  const authorPublicationMatch = path.match(/^\/api\/author\/publications\/([A-Za-z0-9_-]{1,100})$/);
  if (authorPublicationMatch && ["PATCH","DELETE"].includes(method)) {
    if (!requireSession()) return json({ error: "Требуется вход автора." }, 401, cors);
    const existing = await env.DB.prepare("SELECT id FROM publications WHERE id=? AND author_id=?").bind(authorPublicationMatch[1], session.authorId).first();
    if (!existing) return json({ error: "Публикация не найдена." }, 404, cors);
    if (method === "DELETE") {
      await env.DB.prepare("DELETE FROM publications WHERE id=? AND author_id=?").bind(authorPublicationMatch[1], session.authorId).run();
      return json({ ok: true }, 200, cors);
    }
    const body = await request.json().catch(() => null);
    try {
      const fields = publicationFields(body);
      const old = await env.DB.prepare("SELECT status,published FROM publications WHERE id=? AND author_id=?").bind(authorPublicationMatch[1], session.authorId).first();
      const status = ["draft","pending"].includes(body?.status) ? body.status : old.status;
      await env.DB.prepare("UPDATE publications SET title=?,excerpt=?,content=?,category=?,cover_url=?,author_signature=?,seo_title=?,meta_description=?,status=?,published=?,updated_at=? WHERE id=? AND author_id=?")
        .bind(fields.title, fields.excerpt, fields.content, fields.category, fields.coverUrl, fields.authorSignature, fields.seoTitle, fields.metaDescription, status, status === "published" ? 1 : 0, new Date().toISOString(), authorPublicationMatch[1], session.authorId).run();
      return json({ ok: true, id: authorPublicationMatch[1], status }, 200, cors);
    } catch (error) { return json({ error: error.message || "Не удалось обновить публикацию." }, 400, cors); }
  }

  const feedbackMatch = path.match(/^\/api\/publications\/([A-Za-z0-9_-]{1,100})\/(feedback|like|comments)$/);
  if (feedbackMatch) {
    const publicationId = feedbackMatch[1], action = feedbackMatch[2];
    const exists = await env.DB.prepare("SELECT id FROM publications WHERE id=? AND published=1 AND status='published'").bind(publicationId).first();
    if (!exists) return json({ error: "Публикация не найдена." }, 404, cors);
    if (method === "GET" && action === "feedback") {
      const [likes, comments, liked] = await Promise.all([
        env.DB.prepare("SELECT COUNT(*) AS total FROM publication_likes WHERE publication_id=?").bind(publicationId).first(),
        env.DB.prepare("SELECT c.id,c.body,c.created_at,a.display_name FROM publication_comments c JOIN authors a ON a.id=c.author_id WHERE c.publication_id=? AND c.status='visible' ORDER BY c.created_at DESC LIMIT 100").bind(publicationId).all(),
        session ? env.DB.prepare("SELECT id FROM publication_likes WHERE publication_id=? AND author_id=?").bind(publicationId, session.authorId).first() : Promise.resolve(null),
      ]);
      return json({ likes: Number(likes?.total || 0), liked: Boolean(liked), comments: (comments.results || []).map((row) => ({ id: row.id, body: row.body, createdAt: row.created_at, author: row.display_name })) }, 200, cors);
    }
    if (!requireSession()) return json({ error: "Войдите в аккаунт автора, чтобы оставить реакцию." }, 401, cors);
    if (method === "POST" && action === "like") {
      const old = await env.DB.prepare("SELECT id FROM publication_likes WHERE publication_id=? AND author_id=?").bind(publicationId, session.authorId).first();
      if (old) await env.DB.prepare("DELETE FROM publication_likes WHERE id=?").bind(old.id).run();
      else await env.DB.prepare("INSERT INTO publication_likes (id,publication_id,author_id,created_at) VALUES (?,?,?,?)").bind(crypto.randomUUID(), publicationId, session.authorId, new Date().toISOString()).run();
      const count = await env.DB.prepare("SELECT COUNT(*) AS total FROM publication_likes WHERE publication_id=?").bind(publicationId).first();
      return json({ liked: !old, likes: Number(count?.total || 0) }, 200, cors);
    }
    if (method === "POST" && action === "comments") {
      const body = await request.json().catch(() => null);
      const text = clean(body?.body, 2000);
      if (text.length < 2) return json({ error: "Комментарий слишком короткий." }, 400, cors);
      const recent = await env.DB.prepare("SELECT COUNT(*) AS total FROM publication_comments WHERE author_id=? AND created_at >= datetime('now', '-10 minutes')").bind(session.authorId).first();
      if (Number(recent?.total || 0) >= 5) return json({ error: "Вы отправили много комментариев. Попробуйте позже." }, 429, cors);
      const id = crypto.randomUUID();
      await env.DB.prepare("INSERT INTO publication_comments (id,publication_id,author_id,body,status,created_at) VALUES (?,?,?,?,'visible',?)").bind(id, publicationId, session.authorId, text, new Date().toISOString()).run();
      return json({ ok: true, id }, 201, cors);
    }
  }

  if (method === "POST" && path === "/api/admin/link-author-profile") {
    const token = (request.headers.get("Authorization") || "").replace(/^Bearer\\s+/i, "");
    const [payload, signature, extra] = token.split(".");
    let isOwner = false;
    if (payload && signature && !extra && env.SESSION_SECRET) {
      try {
        const expected = await sign(payload, env.SESSION_SECRET);
        const data = JSON.parse(new TextDecoder().decode(fromB64url(payload)));
        isOwner = expected === signature && data.sub === "owner" && Number(data.exp) > Math.floor(Date.now() / 1000);
      } catch { /* invalid owner session */ }
    }
    if (!isOwner) return json({ error: "Требуется вход владельца." }, 401, cors);
    const body = await request.json().catch(() => null);
    const authorId = clean(body?.authorId, 100);
    const author = await env.DB.prepare("SELECT display_name FROM authors WHERE id=? AND status='active'").bind(authorId).first();
    if (!author) return json({ error: "Профиль автора не найден." }, 404, cors);
    const result = await env.DB.prepare("UPDATE publications SET author_id=? WHERE author_id IS NULL AND lower(trim(author))=lower(trim(?))").bind(authorId, author.display_name).run();
    return json({ ok: true, linked: Number(result.meta?.changes || 0) }, 200, cors);
  }

  if (method === "GET" && path === "/api/admin/comments") {
    const token = (request.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    const [payload, signature] = token.split(".");
    let isOwner = false;
    if (payload && signature && env.SESSION_SECRET) {
      try {
        const expected = await sign(payload, env.SESSION_SECRET);
        const data = JSON.parse(new TextDecoder().decode(fromB64url(payload)));
        isOwner = expected === signature && data.sub === "owner" && Number(data.exp) > Math.floor(Date.now() / 1000);
      } catch { /* invalid token */ }
    }
    if (!isOwner) return json({ error: "Требуется вход владельца." }, 401, cors);
    const rows = await env.DB.prepare("SELECT c.id,c.publication_id,c.body,c.status,c.created_at,a.display_name,p.title FROM publication_comments c JOIN authors a ON a.id=c.author_id JOIN publications p ON p.id=c.publication_id ORDER BY c.created_at DESC LIMIT 300").all();
    return json({ items: rows.results || [] }, 200, cors);
  }

  const commentAdminMatch = path.match(/^\/api\/admin\/comments\/([A-Za-z0-9_-]{1,100})$/);
  if (commentAdminMatch && method === "PATCH") {
    const token = (request.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    const [payload, signature] = token.split(".");
    let isOwner = false;
    if (payload && signature && env.SESSION_SECRET) {
      try {
        const expected = await sign(payload, env.SESSION_SECRET);
        const data = JSON.parse(new TextDecoder().decode(fromB64url(payload)));
        isOwner = expected === signature && data.sub === "owner" && Number(data.exp) > Math.floor(Date.now() / 1000);
      } catch { /* invalid token */ }
    }
    if (!isOwner) return json({ error: "Требуется вход владельца." }, 401, cors);
    const body = await request.json().catch(() => null);
    if (!["visible","hidden"].includes(body?.status)) return json({ error: "Неверный статус." }, 400, cors);
    const result = await env.DB.prepare("UPDATE publication_comments SET status=? WHERE id=?").bind(body.status, commentAdminMatch[1]).run();
    return json({ ok: Number(result.meta?.changes || 0) > 0 }, 200, cors);
  }

  return null;
}
