export interface DocxRun {
  text: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
}

export interface DocxBlock {
  type: "paragraph" | "table";
  text: string;
  style?: string;
  runs?: DocxRun[];
  rows?: DocxRun[][][];
}

export interface ParsedDocx {
  content: string;
  paragraphs: number;
  blocks: DocxBlock[];
}

const ZIP_END = 0x06054b50;
const ZIP_ENTRY = 0x02014b50;
const ZIP_LOCAL = 0x04034b50;
const MAX_DOCX_BYTES = 20 * 1024 * 1024;
const MAX_XML_BYTES = 40 * 1024 * 1024;

async function inflateRaw(bytes: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === "undefined") {
    throw new Error("Этот браузер не поддерживает распаковку DOCX. Обновите браузер и попробуйте снова.");
  }
  try {
    const stream = new Blob([bytes.slice().buffer as ArrayBuffer]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
    const reader = stream.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_XML_BYTES) {
        await reader.cancel();
        throw new Error("Текстовая часть DOCX превышает безопасный лимит 40 МБ.");
      }
      chunks.push(value);
    }
    const output = new Uint8Array(total);
    let offset = 0;
    chunks.forEach((chunk) => { output.set(chunk, offset); offset += chunk.byteLength; });
    return output;
  } catch (error) {
    if (error instanceof Error && error.message.includes("безопасный лимит")) throw error;
    throw new Error("Не удалось распаковать DOCX. Возможно, файл повреждён или защищён паролем.");
  }
}

async function readZipEntry(bytes: Uint8Array, entryName: string): Promise<Uint8Array> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const minOffset = Math.max(0, bytes.length - 65_557);
  let endOffset = -1;
  for (let offset = bytes.length - 22; offset >= minOffset; offset -= 1) {
    if (view.getUint32(offset, true) === ZIP_END) {
      endOffset = offset;
      break;
    }
  }
  if (endOffset < 0) throw new Error("Файл DOCX не является корректным ZIP-документом.");

  const entries = view.getUint16(endOffset + 10, true);
  let cursor = view.getUint32(endOffset + 16, true);
  const decoder = new TextDecoder();
  for (let index = 0; index < entries; index += 1) {
    if (cursor + 46 > bytes.length || view.getUint32(cursor, true) !== ZIP_ENTRY) break;
    const method = view.getUint16(cursor + 10, true);
    const compressedSize = view.getUint32(cursor + 20, true);
    const uncompressedSize = view.getUint32(cursor + 24, true);
    const nameLength = view.getUint16(cursor + 28, true);
    const extraLength = view.getUint16(cursor + 30, true);
    const commentLength = view.getUint16(cursor + 32, true);
    const localOffset = view.getUint32(cursor + 42, true);
    const name = decoder.decode(bytes.subarray(cursor + 46, cursor + 46 + nameLength));
    if (name === entryName) {
      if (uncompressedSize > MAX_XML_BYTES || compressedSize > bytes.length) {
        throw new Error("Документ DOCX слишком велик для безопасной обработки.");
      }
      if (localOffset + 30 > bytes.length || view.getUint32(localOffset, true) !== ZIP_LOCAL) {
        throw new Error("Внутренняя структура DOCX повреждена.");
      }
      const localNameLength = view.getUint16(localOffset + 26, true);
      const localExtraLength = view.getUint16(localOffset + 28, true);
      const dataStart = localOffset + 30 + localNameLength + localExtraLength;
      const dataEnd = dataStart + compressedSize;
      if (dataEnd > bytes.length) throw new Error("Содержимое DOCX обрезано.");
      const compressed = bytes.subarray(dataStart, dataEnd);
      if (method === 0) return compressed.slice();
      if (method === 8) return inflateRaw(compressed);
      throw new Error("DOCX использует неподдерживаемый метод сжатия.");
    }
    cursor += 46 + nameLength + extraLength + commentLength;
  }
  throw new Error("В DOCX не найден основной текстовый документ.");
}

function elementText(element: Element): string {
  const pieces: string[] = [];
  const visit = (node: Node) => {
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const current = node as Element;
    const name = current.localName.toLowerCase();
    if (name === "t") {
      pieces.push(current.textContent ?? "");
      return;
    }
    if (name === "tab") {
      pieces.push("\t");
      return;
    }
    if (name === "br" || name === "cr") {
      pieces.push("\n");
      return;
    }
    if (name === "instrtext" || name === "del" || name === "movefrom") return;
    Array.from(current.childNodes).forEach(visit);
  };
  Array.from(element.childNodes).forEach(visit);
  return pieces.join("").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "");
}

export async function parseDocx(file: File): Promise<ParsedDocx> {
  if (file.size < 22 || file.size > MAX_DOCX_BYTES) {
    throw new Error("DOCX должен быть не пустым и не превышать 20 МБ.");
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  const xmlBytes = await readZipEntry(bytes, "word/document.xml");
  const xml = new TextDecoder("utf-8").decode(xmlBytes);
  const document = new DOMParser().parseFromString(xml, "application/xml");
  if (document.querySelector("parsererror")) throw new Error("Не удалось прочитать структуру документа DOCX.");

  const body = Array.from(document.getElementsByTagName("*")).find((node) => node.localName.toLowerCase() === "body");
  if (!body) throw new Error("В DOCX не найден текст документа.");

  const blocks: DocxBlock[] = [];
  let paragraphCount = 0;
  const descendants = (root: Element, name: string) =>
    Array.from(root.getElementsByTagName("*")).filter((node) => node.localName.toLowerCase() === name);
  const readRuns = (paragraph: Element): DocxRun[] => {
    const runs = descendants(paragraph, "r").filter((run) => {
      let parent = run.parentElement;
      while (parent && parent !== paragraph) {
        const parentName = parent.localName.toLowerCase();
        if (parentName === "p" || parentName === "del" || parentName === "movefrom") return false;
        parent = parent.parentElement;
      }
      return true;
    });
    return runs.map((run) => {
      const properties = descendants(run, "rpr")[0];
      const has = (name: string) => Boolean(properties && descendants(properties, name).some((item) => {
        const value = item.getAttribute("val") ?? item.getAttribute("w:val");
        return value !== "0" && value !== "false";
      }));
      return { text: elementText(run), bold: has("b"), italic: has("i"), underline: has("u") };
    }).filter((run) => run.text.length > 0);
  };
  const paragraphStyle = (paragraph: Element) => {
    const style = descendants(paragraph, "pstyle")[0];
    return style?.getAttribute("val") ?? style?.getAttribute("w:val") ?? "";
  };
  const readParagraph = (paragraph: Element): DocxBlock | null => {
    const runs = readRuns(paragraph);
    const text = runs.map((run) => run.text).join("").trim();
    if (!text) return null;
    paragraphCount += 1;
    return { type: "paragraph", text, style: paragraphStyle(paragraph), runs };
  };
  const readTable = (table: Element): DocxBlock | null => {
    const rows = Array.from(table.children).filter((node) => node.localName.toLowerCase() === "tr");
    const parsedRows = rows.map((row) =>
      Array.from(row.children)
        .filter((node) => node.localName.toLowerCase() === "tc")
        .map((cell) =>
          Array.from(cell.children)
            .filter((node) => node.localName.toLowerCase() === "p")
            .flatMap((paragraph) => {
              const block = readParagraph(paragraph);
              return block?.runs ?? [];
            }),
        ),
    );
    const text = parsedRows.map((row) => row.map((cell) => cell.map((run) => run.text).join("")).join("\t")).join("\n");
    return text.trim() ? { type: "table", text, rows: parsedRows } : null;
  };

  Array.from(body.children).forEach((node) => {
    const name = node.localName.toLowerCase();
    if (name === "p") {
      const paragraph = readParagraph(node);
      if (paragraph) blocks.push(paragraph);
    }
    if (name === "tbl") {
      const table = readTable(node);
      if (table) blocks.push(table);
    }
  });

  const content = blocks.map((block) => block.text).join("\n\n").replace(/\n{3,}/g, "\n\n").trim();
  if (!content) throw new Error("В DOCX не найден читаемый текст. Возможно, документ содержит только изображения.");
  return { content, paragraphs: paragraphCount, blocks };
}