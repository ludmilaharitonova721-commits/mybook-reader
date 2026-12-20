import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const worker = await readFile(new URL("../cloudflare/worker.js", import.meta.url), "utf8");
const { default: workerHandler } = await import("../cloudflare/worker.js");

function fakeTranslationDb(rateCount = 0) {
  return {
    prepare(sql) {
      return {
        run: async () => ({ success: true }),
        bind() {
          return {
            first: async () => ({ total: rateCount }),
            run: async () => ({ success: true }),
          };
        },
      };
    },
  };
}

function routeBlock(marker) {
  const start = worker.indexOf(marker);
  assert.notEqual(start, -1, `Expected route marker: ${marker}`);
  const next = worker.indexOf("\n      if (", start + marker.length);
  return worker.slice(start, next === -1 ? worker.length : next);
}

test("public reading endpoints remain available without owner authentication", () => {
  const publicBooks = routeBlock('if (request.method === "GET" && path === "/api/books")');
  const publicBook = routeBlock('if (request.method === "GET" && publicBookMatch)');
  const publicBookFile = routeBlock('if (request.method === "GET" && publicBookFileMatch)');
  const publicPublications = routeBlock('if (request.method === "GET" && path === "/api/publications")');
  const publicAuthors = routeBlock('if (request.method === "GET" && path === "/api/authors")');
  const publicAudio = routeBlock('if (request.method === "GET" && path === "/api/audiobooks")');

  assert.match(publicBooks, /WHERE published=1 AND rights_confirmed=1/);
  assert.match(publicBook, /published=1 AND rights_confirmed=1/);
  assert.match(publicBookFile, /published=1 AND rights_confirmed=1/);
  assert.match(publicPublications, /published = 1 AND status = 'published'/);
  assert.match(publicAuthors, /WHERE published=1/);
  assert.match(publicAudio, /WHERE b\.published=1 AND b\.rights_confirmed=1/);

  for (const block of [publicBooks, publicBook, publicBookFile, publicPublications, publicAuthors, publicAudio]) {
    assert.doesNotMatch(block, /requireAdmin\s*\(/, "Public read routes must not require owner login");
  }
});

test("every owner-management route checks the signed owner session", () => {
  const protectedRoutes = [
    'if (path === "/api/admin/publications" && request.method === "GET")',
    'if (path === "/api/admin/publications" && request.method === "POST")',
    'if (match && path.startsWith("/api/publications/") && request.method === "PATCH")',
    'if (match && path.startsWith("/api/publications/") && request.method === "DELETE")',
    'if (request.method === "GET" && path === "/api/admin/books")',
    'if (request.method === "POST" && path === "/api/admin/books")',
    'if (request.method === "PATCH" && adminBookMatch)',
    'if (path === "/api/admin/creator-submissions" && request.method === "GET")',
    'if (creatorSubmissionMatch && request.method === "PATCH")',
    'if (path === "/api/admin/authors" && request.method === "POST")',
    'if (request.method === "POST" && path === "/api/admin/audiobooks")',
    'if (request.method === "PATCH" && audioBookAdminMatch)',
    'if (request.method === "POST" && audioChapterMatch)',
  ];

  for (const marker of protectedRoutes) {
    const block = routeBlock(marker);
    assert.match(block, /requireAdmin\(request, env\)/, `Missing owner guard in: ${marker}`);
  }
});

test("owner login remains secret-backed and rate-limited", () => {
  const login = routeBlock('if (request.method === "POST" && path === "/api/auth/login")');
  assert.match(login, /env\.ADMIN_EMAIL/);
  assert.match(login, /env\.ADMIN_PASSWORD/);
  assert.match(login, /env\.SESSION_SECRET/);
  assert.match(login, /isRateLimited\(env\.DB, ip\)/);
  assert.match(login, /issueToken\(env\.SESSION_SECRET\)/);
});

test("public creator application cannot grant a role or create an author profile", () => {
  const application = routeBlock('if (request.method === "POST" && path === "/api/creator-submissions")');
  assert.match(application, /status,\s*created_at/);
  assert.match(application, /'pending'/);
  assert.doesNotMatch(application, /INSERT INTO author_profiles/);
  assert.doesNotMatch(application, /user_roles|role\s*=/i);
});

test("reader registration requires the account migration and a configured mail sender", () => {
  assert.match(worker, /readerAccountTablesReady\(env\.DB\)/);
  assert.match(worker, /ACCOUNT_SYSTEM_NOT_READY/);
  const register = routeBlock('if (request.method === "POST" && path === "/api/auth/register")');
  assert.match(register, /env\.RESEND_API_KEY/);
  assert.match(register, /env\.MAIL_FROM/);
  assert.match(register, /PASSWORD_ITERATIONS/);
  assert.match(worker, /PBKDF2/);
  assert.match(register, /'pending'/);
  assert.match(register, /VALUES \(\?,'reader','system',\?\)/);
  assert.doesNotMatch(register, /body\?\.role|body\?\.roles|body\?\.userId/);
  assert.match(register, /env\.DB\.batch\(\[/);
  assert.match(register, /if \(!delivered\)[\s\S]*DELETE FROM users/);
});

test("reader verification tokens are hashed, expiring, and single-use", () => {
  const verify = routeBlock('if (request.method === "POST" && path === "/api/auth/verify-email")');
  assert.match(verify, /sha256Hex\(token\)/);
  assert.match(verify, /used_at IS NULL/);
  assert.match(verify, /expires_at > \?/);
  assert.match(verify, /SET used_at=\?/);
  assert.match(verify, /SET status='active'/);
});

test("reader sessions store token hashes and support server-side revocation", () => {
  const login = routeBlock('if (request.method === "POST" && path === "/api/auth/reader-login")');
  const me = routeBlock('if (request.method === "GET" && path === "/api/account/me")');
  const logout = routeBlock('if (request.method === "POST" && path === "/api/auth/logout")');
  assert.match(login, /await sha256Hex\(token\)/);
  assert.match(login, /INSERT INTO user_sessions/);
  assert.match(me, /readerSession\(env\.DB, getBearer\(request\)\)/);
  assert.match(logout, /SET revoked_at=\?/);
});

test("reader login does not reveal whether an email is registered or pending", () => {
  const login = routeBlock('if (request.method === "POST" && path === "/api/auth/reader-login")');
  assert.match(login, /INVALID_CREDENTIALS/);
  assert.doesNotMatch(login, /EMAIL_NOT_VERIFIED/);
});


test("document translation proxy validates batches and limits upstream usage", () => {
  const languages = routeBlock('if (request.method === "GET" && path === "/api/translation/languages")');
  const translate = routeBlock('if (request.method === "POST" && path === "/api/translation/translate")');
  assert.ok(languages.includes('TRANSLATION_API_BASE_URL + "/languages"'));
  assert.match(translate, /texts.length > 8/);
  assert.match(translate, /value.length > 5000/);
  assert.match(translate, /totalChars > 20000/);
  assert.match(translate, /translationRateLimited\(env\.DB, ip\)/);
  assert.match(translate, /recordTranslationAttempt\(env\.DB, ip\)/);
  assert.ok(translate.includes('TRANSLATION_API_BASE_URL + "/translate"'));
  assert.match(translate, /translatedText.length !== texts.length/);
  assert.doesNotMatch(translate, /console\.log|console\.error/);
});

test("Worker deployment never reruns one-time production D1 migrations", async () => {
  const migration = await readFile(new URL("../cloudflare/migrations/0006_translation_rate_limits.sql", import.meta.url), "utf8");
  const deploy = await readFile(new URL("../.github/workflows/deploy-publications-worker.yml", import.meta.url), "utf8");
  assert.match(migration, /CREATE TABLE IF NOT EXISTS translation_rate_limits/);
  assert.match(migration, /idx_translation_rate_limits_ip_time/);
  assert.match(deploy, /ref: main/);
  assert.match(deploy, /deploy --config wrangler\.toml/);
  assert.doesNotMatch(deploy, /d1 execute|migrations\/000[456]/, "Applied production migrations must not run again during routine deploys");
});

test("Render preview is read-only for production data", async () => {
  const previewOrigin = "https://mybook-universe-release-preview-v2.onrender.com";
  const blocked = await workerHandler.fetch(
    new Request("https://worker.test/api/creator-submissions", {
      method: "POST",
      headers: { Origin: previewOrigin, "Content-Type": "application/json" },
      body: JSON.stringify({ displayName: "Preview", email: "preview@example.invalid" }),
    }),
    { DB: fakeTranslationDb() },
  );
  assert.equal(blocked.status, 403);
  assert.deepEqual(await blocked.json(), { error: "PREVIEW_READ_ONLY" });
  assert.equal(blocked.headers.get("access-control-allow-origin"), previewOrigin);
});


test("translation languages route proxies the live catalogue with MyBook CORS", async () => {
  const originalFetch = globalThis.fetch;
  let upstreamUrl = "";
  globalThis.fetch = async (url) => {
    upstreamUrl = String(url);
    return new Response(JSON.stringify([{ code: "en", name: "English", targets: ["ru"] }]), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };
  try {
    const response = await workerHandler.fetch(
      new Request("https://worker.test/api/translation/languages", {
        headers: { Origin: "https://ludmilaharitonova721-commits.github.io" },
      }),
      { DB: fakeTranslationDb() },
    );
    assert.equal(response.status, 200);
    assert.equal(upstreamUrl, "https://libretranslate-engine-lina.onrender.com/languages");
    assert.equal(response.headers.get("access-control-allow-origin"), "https://ludmilaharitonova721-commits.github.io");
    assert.deepEqual(await response.json(), [{ code: "en", name: "English", targets: ["ru"] }]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("translation route forwards validated batches and returns ordered translations", async () => {
  const originalFetch = globalThis.fetch;
  let upstreamBody;
  globalThis.fetch = async (url, init) => {
    assert.equal(String(url), "https://libretranslate-engine-lina.onrender.com/translate");
    upstreamBody = JSON.parse(init.body);
    return new Response(JSON.stringify({ translatedText: ["Bonjour", "Au revoir"] }), { status: 200 });
  };
  try {
    const response = await workerHandler.fetch(
      new Request("https://worker.test/api/translation/translate", {
        method: "POST",
        headers: {
          Origin: "https://ludmilaharitonova721-commits.github.io",
          "Content-Type": "application/json",
          "CF-Connecting-IP": "203.0.113.10",
        },
        body: JSON.stringify({ q: ["Hello", "Goodbye"], source: "en", target: "fr", format: "text" }),
      }),
      { DB: fakeTranslationDb() },
    );
    assert.equal(response.status, 200);
    assert.deepEqual(upstreamBody, { q: ["Hello", "Goodbye"], source: "en", target: "fr", format: "text" });
    assert.deepEqual(await response.json(), { translatedText: ["Bonjour", "Au revoir"] });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("translation route rejects oversized batches and rate-limits before upstream calls", async () => {
  const originalFetch = globalThis.fetch;
  let upstreamCalls = 0;
  globalThis.fetch = async () => {
    upstreamCalls += 1;
    return new Response(JSON.stringify({ translatedText: ["ok"] }), { status: 200 });
  };
  try {
    const invalid = await workerHandler.fetch(
      new Request("https://worker.test/api/translation/translate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ q: new Array(9).fill("text"), source: "en", target: "fr" }),
      }),
      { DB: fakeTranslationDb() },
    );
    assert.equal(invalid.status, 400);

    const limited = await workerHandler.fetch(
      new Request("https://worker.test/api/translation/translate", {
        method: "POST",
        headers: { "Content-Type": "application/json", "CF-Connecting-IP": "203.0.113.11" },
        body: JSON.stringify({ q: ["Hello"], source: "en", target: "fr" }),
      }),
      { DB: fakeTranslationDb(240) },
    );
    assert.equal(limited.status, 429);
    assert.equal(upstreamCalls, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});


test("all public Render previews are read-only against production data", async () => {
  const previewOrigins = [
    "https://mybook-universe-preview.onrender.com",
    "https://mybook-universe-release-preview-v2.onrender.com",
    "https://mybook-universe-studio-preview.onrender.com",
  ];

  for (const origin of previewOrigins) {
    const response = await workerHandler.fetch(new Request("https://api.example.com/api/auth/register", {
      method: "POST",
      headers: { Origin: origin, "Content-Type": "application/json" },
      body: JSON.stringify({ displayName: "Preview", email: "preview@example.invalid", password: "not-a-real-password" }),
    }), {});

    assert.equal(response.status, 403, `Preview origin must not mutate production: ${origin}`);
    assert.deepEqual(await response.json(), { error: "PREVIEW_READ_ONLY" });
  }
});

test("public Render previews may read public data and use only the translation proxy for writes", async () => {
  const origin = "https://mybook-universe-preview.onrender.com";
  const readResponse = await workerHandler.fetch(new Request("https://api.example.com/health", {
    method: "GET",
    headers: { Origin: origin },
  }), {});

  assert.equal(readResponse.status, 200);
  assert.equal(readResponse.headers.get("access-control-allow-origin"), origin);
});




test("creator work creation never references an update-only existing row", () => {
  const start = worker.indexOf('if (request.method === "POST" && path === "/api/author/works")');
  const end = worker.indexOf('if (request.method === "GET" && path === "/api/admin/creator-works")', start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const createRoute = worker.slice(start, end);
  assert.doesNotMatch(createRoute, /existing\./);
  assert.match(createRoute, /validateCreatorObject\(fileBucket, objectKey, identity.id\)/);
});

test("creator media delivery fetches the R2 object before using its metadata", () => {
  const start = worker.indexOf("const creatorMediaMatch =");
  const end = worker.indexOf('return json({ error: "NOT_FOUND" }, 404, cors);', start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const mediaRoute = worker.slice(start, end);
  assert.match(mediaRoute, /const object = await bucket\.get\(key\)/);
  assert.match(mediaRoute, /const total = Number\(object\.size \|\| 0\)/);
  assert.doesNotMatch(mediaRoute, /object\?\.size/);
});

test("creator API returns a clear not-ready response before its migration is applied", () => {
  assert.match(worker, /CREATOR_SYSTEM_NOT_READY/);
  assert.match(worker, /creator_works','creator_work_comments/);
});


test("owner moderation may retain an author's already-uploaded media", () => {
  const start = worker.indexOf('if (creatorWorkMatch && (request.method === "PATCH" || request.method === "DELETE"))');
  const end = worker.indexOf("const creatorCommentsMatch", start);
  const patchRoute = worker.slice(start, end);
  assert.match(patchRoute, /identity\.role === "owner" && objectKey === existing\.object_key/);
  assert.match(patchRoute, /identity\.role === "owner" && coverKey === existing\.cover_key/);
});

test("admin account management checks the reader account schema before querying it", () => {
  const start = worker.indexOf('if (path === "/api/admin/users" || path === "/api/admin/author-accounts")');
  const end = worker.indexOf("const creatorTables", start);
  const guard = worker.slice(start, end);
  assert.match(guard, /readerAccountTablesReady\(env\.DB\)/);
  assert.match(guard, /ACCOUNT_SYSTEM_NOT_READY/);
});


test("MyBook Universe GitHub Pages origin is enabled for account and creator API calls", async () => {
  const origin = "https://lina1209.github.io";
  const response = await workerHandler.fetch(new Request("https://api.example.com/health", {
    method: "GET",
    headers: { Origin: origin },
  }), {});
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("access-control-allow-origin"), origin);
});

test("registration verification callback is restricted to allowed account and studio verification routes", () => {
  const register = routeBlock('if (request.method === "POST" && path === "/api/auth/register")');
  assert.match(worker, /"https:\/\/lina1209\.github\.io"/);
  assert.match(register, /ALLOWED_ORIGINS\.has\(parsedReturn\.origin\)/);
  assert.match(register, /parsedReturn\.pathname\.endsWith\("\/account\/"\)/);
  assert.match(register, /parsedReturn\.pathname\.endsWith\("\/studio\/verify\/"\)/);
  assert.match(register, /sendVerificationEmail\(env, email, displayName, token, returnUrl\)/);
});

test("manual preview deployment is isolated from production Worker, D1 and R2", async () => {
  const previewConfig = await readFile(new URL("../wrangler.preview.toml.example", import.meta.url), "utf8");
  const previewWorkflow = await readFile(new URL("../.github/workflows/deploy-mybook-universe-preview.yml", import.meta.url), "utf8");
  assert.match(previewConfig, /name = "my-book-reader-api-preview"/);
  assert.match(previewConfig, /database_name = "my-book-reader-preview"/);
  assert.match(previewConfig, /my-book-reader-audio-preview/);
  assert.match(previewConfig, /my-book-reader-library-preview/);
  assert.match(previewWorkflow, /workflow_dispatch:/);
  assert.match(previewWorkflow, /wrangler\.preview\.toml/);
  assert.match(previewWorkflow, /PREVIEW_D1_DATABASE_ID/);
  assert.match(previewWorkflow, /PREVIEW_RESEND_API_KEY/);
  assert.match(previewWorkflow, /PREVIEW_SESSION_SECRET/);
  assert.doesNotMatch(previewWorkflow, /wrangler\.toml(?!\.example)/);
  assert.doesNotMatch(previewWorkflow, /branches:\s*\[main\]/);
});
