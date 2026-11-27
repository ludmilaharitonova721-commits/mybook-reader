export interface EpubChapter {
  title: string;
  content: string;
}

export interface ParsedEpub {
  title: string;
  author: string;
  chapters: EpubChapter[];
  coverBlob?: Blob;
}

const decodeText = (bytes: Uint8Array): string => new TextDecoder("utf-8").decode(bytes);

const findEndOfCentralDirectory = (bytes: DataView): number => {
  const min = Math.max(0, bytes.byteLength - 65557);
  for (let offset = bytes.byteLength - 22; offset >= min; offset -= 1) {
    if (bytes.getUint32(offset, true) === 0x06054b50) {
      const commentLength = bytes.getUint16(offset + 20, true);
      if (offset + 22 + commentLength === bytes.byteLength) return offset;
    }
  }
  throw new Error("Не удалось прочитать структуру EPUB-архива.");
};

const MAX_EXPANDED_BYTES = 100 * 1024 * 1024;
const MAX_ARCHIVE_ENTRIES = 5000;

const inflateRaw = async (compressed: Uint8Array, remainingBytes: number): Promise<Uint8Array> => {
  if (typeof DecompressionStream === "undefined") {
    throw new Error("Этот браузер не поддерживает распаковку EPUB. Обновите браузер.");
  }
  const stream = new Blob([compressed.slice().buffer as ArrayBuffer])
    .stream()
    .pipeThrough(new DecompressionStream("deflate-raw" as CompressionFormat));
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > remainingBytes) {
        await reader.cancel();
        throw new Error("Распакованный EPUB превышает безопасный предел 100 МБ.");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const result = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return result;
};

interface ZipEntry {
  name: string;
  flags: number;
  method: number;
  compressedSize: number;
  uncompressedSize: number;
  localOffset: number;
  dataBoundary: number;
}

const readZipDirectory = (buffer: ArrayBuffer): Map<string, ZipEntry> => {
  const view = new DataView(buffer);
  const end = findEndOfCentralDirectory(view);
  if (view.getUint16(end + 4, true) !== 0 || view.getUint16(end + 6, true) !== 0) {
    throw new Error("Многочастные ZIP-архивы EPUB не поддерживаются.");
  }
  const entryCount = view.getUint16(end + 10, true);
  const centralDirectorySize = view.getUint32(end + 12, true);
  let cursor = view.getUint32(end + 16, true);
  const centralDirectoryStart = cursor;
  const centralDirectoryEnd = cursor + centralDirectorySize;
  if (entryCount === 0xffff || cursor === 0xffffffff || centralDirectorySize === 0xffffffff) {
    throw new Error("ZIP64 EPUB пока не поддерживается.");
  }
  if (entryCount > MAX_ARCHIVE_ENTRIES || centralDirectoryEnd > end) {
    throw new Error("Структура EPUB-архива некорректна или содержит слишком много файлов.");
  }

  const entries = new Map<string, ZipEntry>();
  for (let index = 0; index < entryCount; index += 1) {
    if (cursor + 46 > centralDirectoryEnd || view.getUint32(cursor, true) !== 0x02014b50) {
      throw new Error("Повреждён каталог EPUB-архива.");
    }
    const flags = view.getUint16(cursor + 8, true);
    const method = view.getUint16(cursor + 10, true);
    const compressedSize = view.getUint32(cursor + 20, true);
    const uncompressedSize = view.getUint32(cursor + 24, true);
    const nameLength = view.getUint16(cursor + 28, true);
    const extraLength = view.getUint16(cursor + 30, true);
    const commentLength = view.getUint16(cursor + 32, true);
    const localOffset = view.getUint32(cursor + 42, true);
    const recordEnd = cursor + 46 + nameLength + extraLength + commentLength;
    if (recordEnd > centralDirectoryEnd) {
      throw new Error("Каталог EPUB содержит некорректные смещения.");
    }
    const name = decodeText(new Uint8Array(buffer, cursor + 46, nameLength)).replace(/^\.\//, "");
    cursor = recordEnd;
    if (name.endsWith("/")) continue;
    if (uncompressedSize === 0xffffffff || compressedSize === 0xffffffff || localOffset === 0xffffffff) {
      throw new Error("ZIP64 EPUB пока не поддерживается.");
    }
    if (localOffset + 30 > centralDirectoryStart || localOffset >= centralDirectoryStart) {
      throw new Error("Повреждён файл внутри EPUB-архива.");
    }
    if (entries.has(name)) throw new Error("EPUB содержит повторяющиеся имена файлов.");
    entries.set(name, { name, flags, method, compressedSize, uncompressedSize, localOffset, dataBoundary: centralDirectoryStart });
  }
  if (cursor !== centralDirectoryEnd) {
    throw new Error("Длина каталога EPUB не совпадает с числом записей.");
  }
  return entries;
};

const createZipEntryReader = (buffer: ArrayBuffer, entries: Map<string, ZipEntry>) => {
  const view = new DataView(buffer);
  let expandedBytes = 0;
  const cache = new Map<string, Uint8Array>();

  return async (name: string): Promise<Uint8Array | undefined> => {
    const entry = entries.get(name);
    if (!entry) return undefined;
    const cached = cache.get(name);
    if (cached) return cached;

    if (entry.flags & 0x0001) throw new Error("EPUB с зашифрованными ZIP-записями не поддерживается.");
    if (entry.uncompressedSize > MAX_EXPANDED_BYTES - expandedBytes) {
      throw new Error("Распакованный EPUB превышает безопасный предел 100 МБ.");
    }
    const localOffset = entry.localOffset;
    if (view.getUint32(localOffset, true) !== 0x04034b50) {
      throw new Error("Повреждён файл внутри EPUB-архива.");
    }
    const localFlags = view.getUint16(localOffset + 6, true);
    const localMethod = view.getUint16(localOffset + 8, true);
    if ((localFlags & 0x0001) || localMethod !== entry.method || localFlags !== entry.flags) {
      throw new Error("Параметры ZIP-записи EPUB не совпадают.");
    }
    const localNameLength = view.getUint16(localOffset + 26, true);
    const localExtraLength = view.getUint16(localOffset + 28, true);
    const localHeaderEnd = localOffset + 30 + localNameLength + localExtraLength;
    if (localHeaderEnd > view.byteLength ||
      decodeText(new Uint8Array(buffer, localOffset + 30, localNameLength)).replace(/^\.\//, "") !== name) {
      throw new Error("Имя файла в ZIP-заголовках EPUB не совпадает.");
    }
    const dataOffset = localHeaderEnd;
    const dataEnd = dataOffset + entry.compressedSize;
    if (dataEnd > entry.dataBoundary || dataEnd > view.byteLength) throw new Error("Данные файла выходят за границы EPUB-архива.");

    const compressed = new Uint8Array(buffer, dataOffset, entry.compressedSize);
    let data: Uint8Array;
    if (entry.method === 0) {
      data = new Uint8Array(compressed);
    } else if (entry.method === 8) {
      data = await inflateRaw(compressed, MAX_EXPANDED_BYTES - expandedBytes);
    } else {
      throw new Error(`EPUB использует неподдерживаемый метод сжатия: ${entry.method}.`);
    }
    if (data.byteLength !== entry.uncompressedSize) {
      throw new Error("Размер распакованного файла EPUB не совпадает с каталогом архива.");
    }
    expandedBytes += data.byteLength;
    cache.set(name, data);
    return data;
  };
};
const localName = (element: Element): string => element.localName.toLowerCase();
const childText = (parent: Element, name: string): string => {
  const child = Array.from(parent.getElementsByTagName("*")).find((item) => localName(item) === name);
  return child?.textContent?.trim() ?? "";
};

const resolveArchivePath = (baseFile: string, relativePath: string): string => {
  const clean = relativePath.split("#")[0].split("?")[0];
  const parts = baseFile.split("/").slice(0, -1);
  for (const part of clean.split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") {
      if (parts.length === 0) throw new Error("EPUB содержит путь за пределы архива.");
      parts.pop();
    } else {
      let decoded: string;
      try {
        decoded = decodeURIComponent(part);
      } catch {
        throw new Error("EPUB содержит некорректный URL-путь.");
      }
      if (decoded.includes("/") || decoded.includes("\\") || decoded === "..") {
        throw new Error("EPUB содержит небезопасный путь.");
      }
      parts.push(decoded);
    }
  }
  return parts.join("/");
};

const assertValidXml = (document: Document, description: string): void => {
  if (document.getElementsByTagName("parsererror").length > 0) {
    throw new Error(`Не удалось разобрать XML: ${description}.`);
  }
};

const extractReadableText = (markup: string): string => {
  const documentNode = new DOMParser().parseFromString(markup, "text/html");
  documentNode.querySelectorAll("script, style, nav, svg, noscript").forEach((node) => node.remove());
  const root = documentNode.body;
  const blocks = Array.from(root.querySelectorAll("h1,h2,h3,h4,h5,h6,p,blockquote,li,pre,div"))
    .filter((node) => !node.querySelector("p,h1,h2,h3,h4,h5,h6"))
    .map((node) => node.textContent?.replace(/\s+/g, " ").trim() ?? "")
    .filter(Boolean);
  const text = blocks.length ? blocks.join("\n\n") : root.textContent?.replace(/\s+/g, " ").trim() ?? "";
  return text.trim();
};

export const parseEpub = async (file: File): Promise<ParsedEpub> => {
  if (!file.name.toLowerCase().endsWith(".epub")) {
    throw new Error("Выберите файл с расширением .epub.");
  }
  if (file.size > 20 * 1024 * 1024) {
    throw new Error("Размер EPUB не должен превышать 20 МБ.");
  }
  if (!file.size) throw new Error("Файл EPUB пустой.");

  const archiveBuffer = await file.arrayBuffer();
  const entries = readZipDirectory(archiveBuffer);
  const readEntry = createZipEntryReader(archiveBuffer, entries);
  const containerBytes = await readEntry("META-INF/container.xml");
  if (!containerBytes) throw new Error("В EPUB отсутствует META-INF/container.xml.");

  const container = new DOMParser().parseFromString(decodeText(containerBytes), "application/xml");
  assertValidXml(container, "container.xml");
  const rootfile = Array.from(container.getElementsByTagName("*")).find((item) => localName(item) === "rootfile");
  const packagePath = rootfile?.getAttribute("full-path");
  if (!packagePath) throw new Error("Не найден основной OPF-файл EPUB.");

  const packageBytes = await readEntry(packagePath);
  if (!packageBytes) throw new Error("Основной OPF-файл не найден в архиве.");
  const packageDocument = new DOMParser().parseFromString(decodeText(packageBytes), "application/xml");
  assertValidXml(packageDocument, "OPF");
  const metadata = Array.from(packageDocument.getElementsByTagName("*")).find((item) => localName(item) === "metadata");
  const title = metadata ? childText(metadata, "title") : "";
  const author = metadata ? childText(metadata, "creator") : "";

  const manifest = new Map<string, { href: string; properties: string; mediaType: string }>();
  for (const item of Array.from(packageDocument.getElementsByTagName("*")).filter((node) => localName(node) === "item")) {
    const id = item.getAttribute("id");
    const href = item.getAttribute("href");
    if (id && href) {
      manifest.set(id, {
        href: resolveArchivePath(packagePath, href),
        properties: item.getAttribute("properties") ?? "",
        mediaType: item.getAttribute("media-type") ?? "",
      });
    }
  }

  const spine = Array.from(packageDocument.getElementsByTagName("*")).find((item) => localName(item) === "spine");
  if (!spine) throw new Error("В EPUB отсутствует порядок чтения (spine).");
  const chapterItems = Array.from(spine.getElementsByTagName("*"))
    .filter((item) => localName(item) === "itemref")
    .map((item) => manifest.get(item.getAttribute("idref") ?? ""))
    .filter((item): item is { href: string; properties: string; mediaType: string } => Boolean(item))
    .filter((item) => item.mediaType.includes("html") || /\.(xhtml|html?)$/i.test(item.href));

  const tocTitles = new Map<string, string>();
  const navItem = Array.from(manifest.values()).find((item) => item.properties.split(/\s+/).includes("nav"));
  if (navItem) {
    const navBytes = await readEntry(navItem.href);
    if (navBytes) {
      const navDocument = new DOMParser().parseFromString(decodeText(navBytes), "text/html");
      const navElements = Array.from(navDocument.querySelectorAll("nav"));
      const tocNav = navElements.find((nav) =>
        (nav.getAttribute("epub:type") ?? nav.getAttribute("type") ?? "").split(/\s+/).includes("toc"),
      ) ?? navElements[0];
      tocNav?.querySelectorAll("a[href]").forEach((anchor) => {
        try {
          const href = resolveArchivePath(navItem.href, anchor.getAttribute("href") ?? "");
          const label = anchor.textContent?.replace(/\s+/g, " ").trim();
          if (label && !tocTitles.has(href)) tocTitles.set(href, label);
        } catch {
          // Ignore malformed navigation links; the spine remains authoritative.
        }
      });
    }
  }
  if (tocTitles.size === 0) {
    const ncxItem = Array.from(manifest.values()).find((item) =>
      item.mediaType.includes("ncx") || /\.ncx$/i.test(item.href),
    );
    const ncxBytes = ncxItem ? await readEntry(ncxItem.href) : undefined;
    if (ncxItem && ncxBytes) {
      const ncxDocument = new DOMParser().parseFromString(decodeText(ncxBytes), "application/xml");
      assertValidXml(ncxDocument, "NCX");
      ncxDocument.querySelectorAll("navPoint").forEach((point) => {
        const source = point.querySelector("content")?.getAttribute("src");
        const label = point.querySelector("navLabel text")?.textContent?.replace(/\s+/g, " ").trim();
        if (source && label) {
          try {
            tocTitles.set(resolveArchivePath(ncxItem.href, source), label);
          } catch {
            // Ignore malformed NCX targets.
          }
        }
      });
    }
  }

  const coverMetaId = metadata
    ? Array.from(metadata.getElementsByTagName("*")).find((item) =>
        localName(item) === "meta" && item.getAttribute("name")?.toLowerCase() === "cover",
      )?.getAttribute("content")
    : undefined;
  const coverItem = Array.from(manifest.values()).find((item) =>
    item.properties.split(/\s+/).includes("cover-image"),
  ) ?? (coverMetaId ? manifest.get(coverMetaId) : undefined);
  const coverBytes = coverItem ? await readEntry(coverItem.href) : undefined;
  const coverExtension = coverItem?.href.split(".").pop()?.toLowerCase();
  const coverMime = coverItem?.mediaType || (
    coverExtension === "png" ? "image/png" :
    coverExtension === "webp" ? "image/webp" :
    coverExtension === "gif" ? "image/gif" : "image/jpeg"
  );
  const coverBlob = coverBytes ? new Blob([coverBytes.slice().buffer as ArrayBuffer], { type: coverMime }) : undefined;

  const chapters: EpubChapter[] = [];
  for (const item of chapterItems) {
    const bytes = await readEntry(item.href);
    if (!bytes) continue;
    const markup = decodeText(bytes);
    const documentNode = new DOMParser().parseFromString(markup, "text/html");
    const heading = documentNode.querySelector("h1,h2,h3")?.textContent?.replace(/\s+/g, " ").trim();
    const chapterTitle = tocTitles.get(item.href) || heading || `Глава ${chapters.length + 1}`;
    const content = extractReadableText(markup);
    const contentBlocks = content.split(/\n\n/);
    const normalize = (value: string) => value.replace(/\s+/g, " ").trim().toLocaleLowerCase();
    if (contentBlocks.length && normalize(contentBlocks[0]) === normalize(chapterTitle)) {
      contentBlocks.shift();
    }
    const chapterContent = contentBlocks.join("\n\n").trim();
    if (chapterContent) chapters.push({ title: chapterTitle, content: chapterContent });
  }

  if (!chapters.length) throw new Error("Не удалось извлечь текст глав. Возможно, EPUB защищён или использует неподдерживаемую структуру.");
  return { title: title || file.name.replace(/\.epub$/i, ""), author: author || "Автор не указан", chapters, coverBlob };
};
