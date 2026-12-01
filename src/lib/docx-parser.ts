export interface ParsedDocx {
  content: string;
  paragraphs: number;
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
  return pieces.join("").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "").trim();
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

  const blocks: string[] = [];
  let paragraphCount = 0;
  const readParagraph = (paragraph: Element) => {
    const text = elementText(paragraph);
    if (text) {
      blocks.push(text);
      paragraphCount += 1;
    }
  };
  const readTable = (table: Element) => {
    const rows = Array.from(table.children).filter((node) => node.localName.toLowerCase() === "tr");
    rows.forEach((row) => {
      const cells = Array.from(row.children).filter((node) => node.localName.toLowerCase() === "tc");
      const values = cells.map((cell) =>
        Array.from(cell.children)
          .filter((node) => node.localName.toLowerCase() === "p")
          .map(elementText)
          .filter(Boolean)
          .join("\n"),
      );
      if (values.some(Boolean)) {
        blocks.push(values.join("\t"));
        paragraphCount += values.filter(Boolean).length;
      }
    });
  };

  Array.from(body.children).forEach((node) => {
    const name = node.localName.toLowerCase();
    if (name === "p") readParagraph(node);
    if (name === "tbl") readTable(node);
  });

  const content = blocks.join("\n\n").replace(/\n{3,}/g, "\n\n").trim();
  if (!content) throw new Error("В DOCX не найден читаемый текст. Возможно, документ содержит только изображения.");
  return { content, paragraphs: paragraphCount };
}
