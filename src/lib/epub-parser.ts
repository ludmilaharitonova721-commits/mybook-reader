export interface EpubChapter {
  title: string;
  content: string;
}

export interface ParsedEpub {
  title: string;
  author: string;
  chapters: EpubChapter[];
}

const decodeText = (bytes: Uint8Array): string => new TextDecoder("utf-8").decode(bytes);

const findEndOfCentralDirectory = (bytes: DataView): number => {
  const min = Math.max(0, bytes.byteLength - 65557);
  for (let offset = bytes.byteLength - 22; offset >= min; offset -= 1) {
    if (bytes.getUint32(offset, true) === 0x06054b50) return offset;
  }
  throw new Error("Не удалось прочитать структуру EPUB-архива.");
};

const unzipEntries = async (buffer: ArrayBuffer): Promise<Map<string, Uint8Array>> => {
  const view = new DataView(buffer);
  const end = findEndOfCentralDirectory(view);
  const entryCount = view.getUint16(end + 10, true);
  let cursor = view.getUint32(end + 16, true);
  const files = new Map<string, Uint8Array>();
  let expandedBytes = 0;

  for (let index = 0; index < entryCount; index += 1) {
    if (view.getUint32(cursor, true) !== 0x02014b50) {
      throw new Error("Повреждён каталог EPUB-архива.");
    }
    const method = view.getUint16(cursor + 10, true);
    const compressedSize = view.getUint32(cursor + 20, true);
    const nameLength = view.getUint16(cursor + 28, true);
    const extraLength = view.getUint16(cursor + 30, true);
    const commentLength = view.getUint16(cursor + 32, true);
    const localOffset = view.getUint32(cursor + 42, true);
    const name = decodeText(new Uint8Array(buffer, cursor + 46, nameLength));
    cursor += 46 + nameLength + extraLength + commentLength;

    if (name.endsWith("/")) continue;
    if (view.getUint32(localOffset, true) !== 0x04034b50) {
      throw new Error("Повреждён файл внутри EPUB-архива.");
    }
    const localNameLength = view.getUint16(localOffset + 26, true);
    const localExtraLength = view.getUint16(localOffset + 28, true);
    const dataOffset = localOffset + 30 + localNameLength + localExtraLength;
    const compressed = new Uint8Array(buffer, dataOffset, compressedSize);
    let data: Uint8Array;

    if (method === 0) {
      data = new Uint8Array(compressed);
    } else if (method === 8) {
      if (typeof DecompressionStream === "undefined") {
        throw new Error("Этот браузер не поддерживает распаковку EPUB. Обновите браузер.");
      }
      const stream = new Blob([compressed.slice().buffer as ArrayBuffer]).stream().pipeThrough(
        new DecompressionStream("deflate-raw" as CompressionFormat),
      );
      data = new Uint8Array(await new Response(stream).arrayBuffer());
    } else {
      throw new Error(`EPUB использует неподдерживаемый метод сжатия: ${method}.`);
    }

    expandedBytes += data.byteLength;
    if (expandedBytes > 100 * 1024 * 1024) {
      throw new Error("Распакованный EPUB превышает безопасный предел 100 МБ.");
    }
    files.set(name.replace(/^\.\//, ""), data);
  }

  return files;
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
    if (part === "..") parts.pop();
    else parts.push(decodeURIComponent(part));
  }
  return parts.join("/");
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

  const files = await unzipEntries(await file.arrayBuffer());
  const containerBytes = files.get("META-INF/container.xml");
  if (!containerBytes) throw new Error("В EPUB отсутствует META-INF/container.xml.");

  const container = new DOMParser().parseFromString(decodeText(containerBytes), "application/xml");
  const rootfile = Array.from(container.getElementsByTagName("*")).find((item) => localName(item) === "rootfile");
  const packagePath = rootfile?.getAttribute("full-path");
  if (!packagePath) throw new Error("Не найден основной OPF-файл EPUB.");

  const packageBytes = files.get(packagePath);
  if (!packageBytes) throw new Error("Основной OPF-файл не найден в архиве.");
  const packageDocument = new DOMParser().parseFromString(decodeText(packageBytes), "application/xml");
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
    const navBytes = files.get(navItem.href);
    if (navBytes) {
      const navDocument = new DOMParser().parseFromString(decodeText(navBytes), "text/html");
      navDocument.querySelectorAll("nav a[href]").forEach((anchor) => {
        const href = resolveArchivePath(navItem.href, anchor.getAttribute("href") ?? "");
        const label = anchor.textContent?.replace(/\s+/g, " ").trim();
        if (label) tocTitles.set(href, label);
      });
    }
  } else {
    const ncxItem = Array.from(manifest.values()).find((item) =>
      item.mediaType.includes("ncx") || /\.ncx$/i.test(item.href),
    );
    const ncxBytes = ncxItem ? files.get(ncxItem.href) : undefined;
    if (ncxItem && ncxBytes) {
      const ncxDocument = new DOMParser().parseFromString(decodeText(ncxBytes), "application/xml");
      ncxDocument.querySelectorAll("navPoint").forEach((point) => {
        const source = point.querySelector("content")?.getAttribute("src");
        const label = point.querySelector("navLabel text")?.textContent?.replace(/\s+/g, " ").trim();
        if (source && label) tocTitles.set(resolveArchivePath(ncxItem.href, source), label);
      });
    }
  }

  const chapters: EpubChapter[] = [];
  for (const item of chapterItems) {
    const bytes = files.get(item.href);
    if (!bytes) continue;
    const markup = decodeText(bytes);
    const documentNode = new DOMParser().parseFromString(markup, "text/html");
    const heading = documentNode.querySelector("h1,h2,h3")?.textContent?.replace(/\s+/g, " ").trim();
    const content = extractReadableText(markup);
    if (content) chapters.push({ title: tocTitles.get(item.href) || heading || `Глава ${chapters.length + 1}`, content });
  }

  if (!chapters.length) throw new Error("Не удалось извлечь текст глав. Возможно, EPUB защищён или использует неподдерживаемую структуру.");
  return { title: title || file.name.replace(/\.epub$/i, ""), author: author || "Автор не указан", chapters };
};
