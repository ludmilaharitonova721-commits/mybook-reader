import test from "node:test";
import assert from "node:assert/strict";
import {
  assertLibreTranslateLanguagePair,
  createLibreTranslateBatch,
  getLibreTranslateLanguages,
} from "../src/lib/translation/libretranslate-provider.mjs";

const languages = [
  { code: "ru", name: "Russian", targets: ["en"] },
  { code: "en", name: "English", targets: ["ru"] },
];

test("language catalogue is read from the live provider and unsupported pairs are rejected", async () => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url: String(url), init });
    return new Response(JSON.stringify(languages), { status: 200, headers: { "Content-Type": "application/json" } });
  };

  const found = await getLibreTranslateLanguages({ baseUrl: "https://api.example.test", fetchImpl });
  assert.deepEqual(found.map((item) => item.code), ["ru", "en"]);
  assert.equal(await assertLibreTranslateLanguagePair("ru", "en", { baseUrl: "https://api.example.test", fetchImpl }), true);
  await assert.rejects(
    assertLibreTranslateLanguagePair("ru", "kk", { baseUrl: "https://api.example.test", fetchImpl }),
    /не установлен/i,
  );
  assert.equal(calls.length, 3);
});

test("batch adapter sends q as an array and preserves response order", async () => {
  let request;
  const fetchImpl = async (url, init) => {
    request = { url: String(url), init, body: JSON.parse(init.body) };
    return new Response(JSON.stringify({ translatedText: ["Bonjour", "Au revoir"] }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };
  const controller = new AbortController();
  const translate = createLibreTranslateBatch({
    baseUrl: "https://api.example.test",
    source: "en",
    target: "fr",
    fetchImpl,
  });

  const result = await translate(["Hello", "Goodbye"], { signal: controller.signal });
  assert.deepEqual(result, ["Bonjour", "Au revoir"]);
  assert.equal(request.url, "https://api.example.test/translate");
  assert.deepEqual(request.body.q, ["Hello", "Goodbye"]);
  assert.equal(request.body.source, "en");
  assert.equal(request.body.target, "fr");
  assert.equal(request.init.signal, controller.signal);
});

test("batch adapter rejects provider responses with missing translations", async () => {
  const translate = createLibreTranslateBatch({
    baseUrl: "https://api.example.test",
    source: "en",
    target: "fr",
    fetchImpl: async () => new Response(JSON.stringify({ translatedText: ["Bonjour"] }), { status: 200 }),
  });
  await assert.rejects(translate(["Hello", "Goodbye"]), /неполный пакет/i);
});

test("batch adapter enforces the deployed engine's batch and character limits", async () => {
  let calls = 0;
  const translate = createLibreTranslateBatch({
    baseUrl: "https://api.example.test",
    source: "en",
    target: "fr",
    fetchImpl: async () => {
      calls += 1;
      return new Response(JSON.stringify({ translatedText: ["ok"] }), { status: 200 });
    },
  });
  await assert.rejects(translate(new Array(9).fill("text")), /до 8 фрагментов/i);
  await assert.rejects(translate(["x".repeat(5001)]), /до 5000 символов/i);
  assert.equal(calls, 0);
});
