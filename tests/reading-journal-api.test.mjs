import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const worker = await readFile(new URL("../cloudflare/worker.js", import.meta.url), "utf8");
const migration = await readFile(new URL("../cloudflare/migrations/0006_live_reading_journal.sql", import.meta.url), "utf8");

function block(marker) {
  const start = worker.indexOf(marker);
  assert.notEqual(start, -1, `Missing route marker: ${marker}`);
  const next = worker.indexOf("\n      if (", start + marker.length);
  return worker.slice(start, next === -1 ? worker.length : next);
}

test("reading events accept only public works and bounded event types", () => {
  const route = block('if (request.method === "POST" && path === "/api/reading-events")');
  assert.match(route, /\["book", "publication"\]/);
  assert.match(route, /\["open", "start", "progress", "complete"\]/);
  assert.match(route, /published=1 AND rights_confirmed=1/);
  assert.match(route, /status='published'/);
  assert.match(route, /sha256Hex\("guest:" \+ visitorId\)/);
  assert.match(route, /sha256Hex\("reader:" \+ session.id\)/);
  assert.match(route, /-10 seconds/);
});

test("author journal is scoped to authenticated author-owned content", () => {
  const route = block('if (request.method === "GET" && path === "/api/author/reading-journal")');
  assert.match(route, /readerSession\(env.DB, getBearer\(request\)\)/);
  assert.match(route, /session.roles.includes\("author"\)/);
  assert.match(route, /author_content.author_user_id=\?/);
  assert.match(route, /LIMIT \? OFFSET \?/);
  assert.match(route, /COUNT\(DISTINCT reading_events.visitor_key_hash\)/);
});

test("reader nickname is private by default and requires explicit opt-in", () => {
  const route = block('if (path === "/api/account/privacy" && request.method === "PATCH")');
  assert.match(route, /typeof body\?\.showNicknameInJournal !== "boolean"/);
  assert.match(route, /show_nickname_in_journal/);
  assert.match(route, /COALESCE\(reader_privacy.show_nickname_in_journal,0\)=1/);
  assert.match(migration, /show_nickname_in_journal INTEGER NOT NULL DEFAULT 0/);
});

test("migration stores visitor hashes and no IP addresses", () => {
  assert.match(migration, /visitor_key_hash TEXT NOT NULL/);
  assert.match(migration, /reader_user_id TEXT REFERENCES users\(id\) ON DELETE SET NULL/);
  assert.doesNotMatch(migration, /ip_address|client_ip/i);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS author_content/);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS reading_events/);
});
