export const LIBRETRANSLATE_BASE_URL = "https://my-book-reader-api.ludmilaharitonova721.workers.dev/api/translation";
const MAX_BATCH_ITEMS = 8;
const MAX_TEXT_CHARS = 5000;

function endpointUrl(baseUrl, path) {
  const url = new URL(baseUrl);
  if (url.protocol !== "https:" && url.hostname !== "localhost" && url.hostname !== "127.0.0.1") {
    throw new Error("Для перевода разрешён только защищённый HTTPS endpoint.");
  }
  return new URL(path.replace(/^\/+/, ""), url.href.replace(/\/+$/, "") + "/").toString();
}

async function readJson(response) {
  try { return await response.json(); }
  catch { return null; }
}

export async function getLibreTranslateLanguages(options = {}) {
  const baseUrl = options.baseUrl ?? LIBRETRANSLATE_BASE_URL;
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  if (typeof fetchImpl !== "function") throw new Error("В этом браузере недоступен сетевой запрос.");
  const response = await fetchImpl(endpointUrl(baseUrl, "/languages"), {
    method: "GET",
    headers: { Accept: "application/json" },
    signal: options.signal,
  });
  const payload = await readJson(response);
  if (!response.ok || !Array.isArray(payload)) {
    throw new Error(payload?.error || "Не удалось получить список языков переводчика.");
  }
  return payload.filter((item) =>
    item && typeof item.code === "string" && Array.isArray(item.targets),
  );
}

export async function assertLibreTranslateLanguagePair(source, target, options = {}) {
  const languages = await getLibreTranslateLanguages(options);
  const targetExists = languages.some((language) => language.code === target);
  if (!targetExists) throw new Error("Выбранный язык перевода пока не установлен на сервере.");
  if (source === "auto") return true;
  const sourceLanguage = languages.find((language) => language.code === source);
  if (!sourceLanguage || !sourceLanguage.targets.includes(target)) {
    throw new Error("На сервере нет проверенной модели для выбранной языковой пары.");
  }
  return true;
}

/**
 * Creates a LibreTranslate batch adapter for the user's self-hosted engine.
 * The engine accepts an array in q and returns translatedText in the same order.
 */
export function createLibreTranslateBatch(options = {}) {
  const baseUrl = options.baseUrl ?? LIBRETRANSLATE_BASE_URL;
  const source = options.source;
  const target = options.target;
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  if (typeof source !== "string" || !source || typeof target !== "string" || !target || source === target) {
    throw new Error("Укажите разные исходный язык и язык перевода.");
  }
  if (typeof fetchImpl !== "function") throw new Error("В этом браузере недоступен сетевой запрос.");

  return async (texts, context = {}) => {
    if (!Array.isArray(texts) || texts.length < 1 || texts.length > MAX_BATCH_ITEMS ||
        texts.some((item) => typeof item !== "string" || !item.trim() || item.length > MAX_TEXT_CHARS)) {
      throw new Error("Пакет перевода превышает ограничения сервера: до 8 фрагментов и до 5000 символов в каждом.");
    }
    const response = await fetchImpl(endpointUrl(baseUrl, "/translate"), {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ q: texts, source, target, format: "text" }),
      signal: context.signal,
    });
    const payload = await readJson(response);
    if (!response.ok) {
      const reason = typeof payload?.error === "string" ? payload.error : "HTTP " + response.status;
      throw new Error("Сервер перевода отклонил запрос: " + reason);
    }
    const translated = payload?.translatedText;
    if (!Array.isArray(translated) || translated.length !== texts.length ||
        translated.some((item) => typeof item !== "string" || !item.trim())) {
      throw new Error("Сервер вернул неполный пакет перевода.");
    }
    return translated;
  };
}
