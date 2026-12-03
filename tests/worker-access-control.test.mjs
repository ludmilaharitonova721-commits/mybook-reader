import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const worker = await readFile(new URL("../cloudflare/worker.js", import.meta.url), "utf8");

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


test("reader verification resend is rate-limited, preserves old tokens on mail failure, and avoids account enumeration", () => {
  const resend = routeBlock('if (request.method === "POST" && path === "/api/auth/resend-verification")');
  assert.match(resend, /readerRateLimited\\(env\\.DB, "resend_verification", ip, 3\\)/);
  assert.match(resend, /status='pending'/);
  assert.match(resend, /INSERT INTO email_verification_tokens/);
  assert.match(resend, /const delivered = await sendVerificationEmail/);
  assert.match(resend, /if \\(delivered\\)/);
  assert.match(resend, /token_hash<>\\?/);
  assert.match(resend, /else \\{/);
  assert.match(resend, /SET used_at=\\?/);
  assert.match(resend, /Если для этого адреса ожидает подтверждения аккаунт/);
  assert.doesNotMatch(resend, /NOT_FOUND|USER_NOT_FOUND|EMAIL_NOT_REGISTERED/);
});
