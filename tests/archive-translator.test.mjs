import test from "node:test";
import assert from "node:assert/strict";
import JSZip from "jszip";
import { translateDocxArchive, translateEpubArchive, translateXlsxArchive, translateFb2Document, translateRtfDocument } from "../src/lib/translation/archive-translator.mjs";

function fileFrom(bytes, name) {
  const copy = bytes.slice();
  return {
    name,
    arrayBuffer: async () => copy.buffer.slice(copy.byteOffset, copy.byteOffset + copy.byteLength),
  };
}

async function readZip(bytes) {
  return JSZip.loadAsync(bytes, { checkCRC32: true });
}

function decodeXml(value) {
  return value
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&apos;", "'")
    .replaceAll("&amp;", "&");
}

function textRuns(xml, tag) {
  const pattern = new RegExp("<" + tag + "\\b[^>]*>([\\s\\S]*?)</" + tag + "\\s*>", "gi");
  return [...xml.matchAll(pattern)].map((match) => decodeXml(match[1]));
}

test("DOCX translation keeps the original package, styles, images, tables and headers", async () => {
  const source = new JSZip();
  const documentXml = '<?xml version="1.0" encoding="UTF-8"?>' +
    '<w:document xmlns:w="urn:w"><w:body>' +
    '<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr>' +
    '<w:r><w:rPr><w:b/></w:rPr><w:t>Hello </w:t></w:r>' +
    '<w:r><w:rPr><w:i/></w:rPr><w:t>world</w:t></w:r></w:p>' +
    '<w:tbl><w:tr><w:tc><w:p><w:r><w:t>Cell</w:t></w:r></w:p></w:tc></w:tr></w:tbl>' +
    '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/></w:sectPr></w:body></w:document>';
  const headerXml = '<w:hdr xmlns:w="urn:w"><w:p><w:r><w:t>Header</w:t></w:r></w:p></w:hdr>';
  const stylesXml = '<w:styles><w:style w:styleId="Heading1"><w:name w:val="Heading 1"/></w:style></w:styles>';
  const image = new Uint8Array([0, 1, 2, 3, 250, 251, 252]);
  source.file("word/document.xml", documentXml);
  source.file("word/header1.xml", headerXml);
  source.file("word/styles.xml", stylesXml);
  source.file("word/media/image1.png", image);
  source.file("word/_rels/document.xml.rels", '<Relationships><Relationship Id="rId1" Target="media/image1.png"/></Relationships>');
  const original = await source.generateAsync({ type: "uint8array", compression: "DEFLATE" });
  const before = original.slice();

  const result = await translateDocxArchive(fileFrom(original, "novel.docx"), async (items) => items.map((item) => ({
    "Hello world": "Bonjour tout le monde",
    "Hello ": "Bonjour ",
    world: "tout le monde",
    Cell: "Cellule",
    Header: "Entête",
  })[item] ?? item));

  assert.equal(result.filename, "novel.translated.docx");
  assert.equal(result.translatedBlocks, 3);
  assert.deepEqual(original, before, "the input bytes must remain untouched");

  const output = await readZip(result.bytes);
  const input = await readZip(original);
  assert.deepEqual(Object.keys(output.files).sort(), Object.keys(input.files).sort());

  const translatedDocument = await output.file("word/document.xml").async("string");
  const translatedHeader = await output.file("word/header1.xml").async("string");
  assert.deepEqual(textRuns(translatedDocument, "w:t").slice(0, 2), ["Bonjour ", "tout le monde"]);
  assert.match(translatedDocument, /<w:r><w:rPr><w:b\/><\/w:rPr><w:t[^>]*>Bonjour <\/w:t><\/w:r>/);
  assert.match(translatedDocument, /<w:r><w:rPr><w:i\/><\/w:rPr><w:t[^>]*>tout le monde<\/w:t><\/w:r>/);
  assert.equal(textRuns(translatedDocument, "w:t")[2], "Cellule");
  assert.equal(textRuns(translatedHeader, "w:t").join(""), "Entête");
  assert.match(translatedDocument, /<w:b\/>/);
  assert.match(translatedDocument, /<w:i\/>/);
  assert.match(translatedDocument, /w:val="Heading1"/);
  assert.match(translatedDocument, /<w:sectPr>/);
  assert.equal(await output.file("word/styles.xml").async("string"), stylesXml);
  assert.deepEqual(await output.file("word/media/image1.png").async("uint8array"), image);
  assert.equal(await output.file("word/_rels/document.xml.rels").async("string"),
    await input.file("word/_rels/document.xml.rels").async("string"));
});

test("EPUB translation keeps package resources and places stored mimetype first", async () => {
  const source = new JSZip();
  const chapter = '<?xml version="1.0" encoding="UTF-8"?>' +
    '<html xmlns="http://www.w3.org/1999/xhtml"><head><title>Book title</title>' +
    '<style>.chapter { color: red; }</style></head><body>' +
    '<p>Привет <em>мир!</em></p><p><code>const value = 1;</code></p></body></html>';
  const css = "body { font-family: serif; }";
  const cover = new Uint8Array([9, 8, 7, 6, 5]);
  source.file("mimetype", "application/epub+zip", { compression: "STORE" });
  source.file("META-INF/container.xml", '<container><rootfile full-path="OEBPS/content.opf"/></container>');
  source.file("OEBPS/content.opf", '<package xmlns:dc="urn:dc"><metadata><dc:title>Book title</dc:title><dc:creator>Author Name</dc:creator><dc:language>en</dc:language><meta property="dcterms:modified">2026-12-11T00:00:00Z</meta></metadata></package>');
  source.file("OEBPS/chapter.xhtml", chapter);
  source.file("OEBPS/styles/book.css", css);
  source.file("OEBPS/images/cover.jpg", cover);
  source.file("OEBPS/nav.xhtml", '<html><body><nav><ol><li><a href="chapter.xhtml">Contents</a></li></ol></nav></body></html>');
  const original = await source.generateAsync({ type: "uint8array", compression: "DEFLATE" });
  const before = original.slice();

  const result = await translateEpubArchive(fileFrom(original, "book.epub"), async (items) => items.map((item) => ({
    "Book title": "Titre du livre",
    "Привет мир!": "Hello world!",
    "Привет ": "Hello ",
    "мир!": "world!",
    Contents: "Sommaire",
  })[item] ?? item));

  assert.equal(result.filename, "book.translated.epub");
  assert.equal(result.translatedBlocks, 4);
  assert.deepEqual(original, before, "the input bytes must remain untouched");

  const output = await readZip(result.bytes);
  const input = await readZip(original);
  assert.equal(Object.keys(output.files)[0], "mimetype");
  assert.deepEqual(Object.keys(output.files).sort(), Object.keys(input.files).sort());
  assert.equal((await output.file("mimetype").async("string")).trim(), "application/epub+zip");

  const translatedChapter = await output.file("OEBPS/chapter.xhtml").async("string");
  assert.match(translatedChapter, /<title>Titre du livre<\/title>/);
  assert.match(translatedChapter, /<p>Hello <em>world!<\/em><\/p>/);
  assert.match(translatedChapter, /Hello <em>world!<\/em>/);
  assert.match(translatedChapter, /<code>const value = 1;<\/code>/);
  assert.match(translatedChapter, /\.chapter \{ color: red; \}/);
  assert.equal(await output.file("OEBPS/styles/book.css").async("string"), css);
  assert.deepEqual(await output.file("OEBPS/images/cover.jpg").async("uint8array"), cover);
  assert.match(await output.file("OEBPS/nav.xhtml").async("string"), /Sommaire/);
  const translatedOpf = await output.file("OEBPS/content.opf").async("string");
  assert.match(translatedOpf, /<dc:title>Titre du livre<\/dc:title>/);
  assert.match(translatedOpf, /<dc:creator>Author Name<\/dc:creator>/);
  assert.match(translatedOpf, /<dc:language>en<\/dc:language>/);
  assert.match(translatedOpf, /2026-12-11T00:00:00Z/);
});

test("archive translation rejects incomplete provider output without changing the original", async () => {
  const source = new JSZip();
  source.file("word/document.xml", '<w:document><w:body><w:p><w:r><w:t>Text</w:t></w:r></w:p></w:body></w:document>');
  const original = await source.generateAsync({ type: "uint8array" });
  const before = original.slice();

  await assert.rejects(
    translateDocxArchive(fileFrom(original, "sample.docx"), async () => []),
    /неполный ответ/i,
  );
  assert.deepEqual(original, before);
});

test("DOCX archive translation refuses encrypted packages", async () => {
  const source = new JSZip();
  source.file("word/document.xml", '<w:document><w:body><w:p><w:r><w:t>Text</w:t></w:r></w:p></w:body></w:document>');
  source.file("EncryptedPackage", new Uint8Array([1, 2, 3]));
  const original = await source.generateAsync({ type: "uint8array" });
  await assert.rejects(
    translateDocxArchive(fileFrom(original, "locked.docx"), async (items) => items),
    /защищён паролем/i,
  );
});


test("stored-book adapter creates a separate translated copy and keeps the original record", async () => {
  const { translateStoredBookArchive } = await import("../src/lib/translation/stored-book-adapter.mjs");
  const source = new JSZip();
  source.file("word/document.xml", '<w:document><w:body><w:p><w:r><w:t>Hello</w:t></w:r></w:p></w:body></w:document>');
  const bytes = await source.generateAsync({ type: "uint8array" });
  const originalBlob = new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });
  const originalRecord = {
    id: "original-book-id",
    title: "My book",
    author: "Author",
    fileFormat: "docx",
    content: "Hello",
    progress: 42,
    currentPage: 7,
    coverUrl: "https://example.test/cover.jpg",
  };
  const before = await originalBlob.arrayBuffer();

  const translated = await translateStoredBookArchive(
    originalRecord,
    originalBlob,
    "fr",
    async (items) => items.map((item) => item === "Hello" ? "Bonjour" : item),
  );

  assert.notEqual(translated.id, originalRecord.id);
  assert.equal(translated.title, "My book (fr)");
  assert.equal(translated.translationSourceId, originalRecord.id);
  assert.equal(translated.translationLanguage, "fr");
  assert.equal(translated.fileFormat, "docx");
  assert.equal(translated.progress, 0);
  assert.equal(translated.currentPage, 1);
  assert.equal(translated.content, undefined);
  assert.ok(translated.fileBlob instanceof Blob);
  assert.notEqual(translated.fileBlob, originalBlob);
  assert.deepEqual(await originalBlob.arrayBuffer(), before);
  assert.equal(originalRecord.title, "My book");
  assert.equal(originalRecord.progress, 42);
});


test("stored-book workflow connects archive preservation, recovery pipeline and LibreTranslate batches", async () => {
  const { translateStoredBookWithLibreTranslate } = await import("../src/lib/translation/stored-book-adapter.mjs");
  const source = new JSZip();
  source.file("word/document.xml", '<w:document><w:body><w:p><w:r><w:t>Привет</w:t></w:r></w:p></w:body></w:document>');
  const bytes = await source.generateAsync({ type: "uint8array" });
  const originalBlob = new Blob([bytes]);
  const calls = [];
  const fetchImpl = async (url, init = {}) => {
    calls.push({ url: String(url), body: init.body ? JSON.parse(init.body) : null });
    if (String(url).endsWith("/languages")) {
      return new Response(JSON.stringify([
        { code: "ru", name: "Russian", targets: ["en"] },
        { code: "en", name: "English", targets: ["ru"] },
      ]), { status: 200 });
    }
    const q = JSON.parse(init.body).q;
    return new Response(JSON.stringify({ translatedText: q.map((item) => item === "Привет" ? "Hello" : item) }), { status: 200 });
  };
  const record = { id: "source-1", title: "Книга", author: "Автор", fileFormat: "docx", progress: 50 };

  const translated = await translateStoredBookWithLibreTranslate(
    record,
    originalBlob,
    "ru",
    "en",
    { baseUrl: "https://api.example.test", fetchImpl },
  );

  assert.equal(calls[0].url, "https://api.example.test/languages");
  assert.equal(calls[1].url, "https://api.example.test/translate");
  assert.deepEqual(calls[1].body.q, ["Привет"]);
  assert.equal(translated.translationLanguage, "en");
  assert.equal(translated.translationSourceId, "source-1");
  const outputZip = await readZip(new Uint8Array(await translated.fileBlob.arrayBuffer()));
  assert.match(await outputZip.file("word/document.xml").async("string"), />Hello</);
  assert.equal(record.progress, 50);
  assert.equal(record.title, "Книга");
});


test("XLSX translation preserves workbook package, formulas, numeric cells, styles and rich-text runs", async () => {
  const source = new JSZip();
  const sharedStrings = '<sst xmlns="urn:sheet"><si><t>Hello</t></si>' +
    '<si><r><rPr><b/></rPr><t>Bold </t></r><r><rPr><i/></rPr><t>title</t></r></si>' +
    '<si><rPh sb="0" eb="2"><t>phonetic</t></rPh><t>World</t></si></sst>';
  const sheet = '<worksheet><sheetData><row>' +
    '<c r="A1" t="s"><v>0</v></c><c r="A2" t="inlineStr"><is><t>Inline label</t></is></c>' +
    '<c r="B1"><f>SUM(A1:A2)</f><v>7</v></c><c r="B2" t="n"><v>123</v></c>' +
    '</row></sheetData></worksheet>';
  const comments = '<comments><comment ref="A1"><text><t>Note</t></text></comment></comments>';
  const chart = '<c:chartSpace xmlns:c="urn:c" xmlns:a="urn:a"><c:title><c:tx><c:rich>' +
    '<a:p><a:r><a:t>Chart title</a:t></a:r></a:p></c:rich></c:tx></c:title></c:chartSpace>';
  const styles = '<styleSheet><fonts><font><b/></font></fonts></styleSheet>';
  const image = new Uint8Array([8, 6, 7, 5, 3, 0, 9]);
  source.file("[Content_Types].xml", '<Types/>');
  source.file("xl/workbook.xml", '<workbook><sheets><sheet name="Sheet1" sheetId="1" r:id="rId1"/></sheets></workbook>');
  source.file("xl/_rels/workbook.xml.rels", '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>');
  source.file("xl/sharedStrings.xml", sharedStrings);
  source.file("xl/worksheets/sheet1.xml", sheet);
  source.file("xl/comments1.xml", comments);
  source.file("xl/charts/chart1.xml", chart);
  source.file("xl/styles.xml", styles);
  source.file("xl/media/image1.png", image);
  const original = await source.generateAsync({ type: "uint8array", compression: "DEFLATE" });
  const before = original.slice();

  const result = await translateXlsxArchive(fileFrom(original, "budget.xlsx"), async (items) => items.map((item) => ({
    Hello: "Bonjour",
    "Bold ": "Gras ",
    title: "titre",
    World: "Monde",
    "Inline label": "Étiquette",
    Note: "Remarque",
    "Chart title": "Titre graphique",
  })[item] ?? item));

  assert.equal(result.filename, "budget.translated.xlsx");
  assert.equal(result.translatedBlocks, 6);
  assert.deepEqual(original, before, "the input workbook bytes must remain untouched");

  const output = await readZip(result.bytes);
  const input = await readZip(original);
  assert.deepEqual(Object.keys(output.files).sort(), Object.keys(input.files).sort());
  const translatedStrings = await output.file("xl/sharedStrings.xml").async("string");
  assert.deepEqual(textRuns(translatedStrings, "t"), ["Bonjour", "Gras ", "titre", "phonetic", "Monde"]);
  assert.match(translatedStrings, /<rPr><b\/><\/rPr><t[^>]*>Gras <\/t>/);
  assert.match(translatedStrings, /<rPr><i\/><\/rPr><t[^>]*>titre<\/t>/);
  assert.match(translatedStrings, /<rPh[^>]*><t>phonetic<\/t><\/rPh>/);

  const translatedSheet = await output.file("xl/worksheets/sheet1.xml").async("string");
  assert.match(translatedSheet, /<is><t[^>]*>Étiquette<\/t><\/is>/);
  assert.match(translatedSheet, /<f>SUM\(A1:A2\)<\/f><v>7<\/v>/);
  assert.match(translatedSheet, /<c r="B2" t="n"><v>123<\/v><\/c>/);
  assert.match(await output.file("xl/comments1.xml").async("string"), /Remarque/);
  assert.match(await output.file("xl/charts/chart1.xml").async("string"), /Titre graphique/);
  assert.equal(await output.file("xl/styles.xml").async("string"), styles);
  assert.deepEqual(await output.file("xl/media/image1.png").async("uint8array"), image);
  assert.equal(await output.file("xl/_rels/workbook.xml.rels").async("string"),
    await input.file("xl/_rels/workbook.xml.rels").async("string"));
});


test("stored-book adapter creates an independent translated XLSX copy", async () => {
  const { translateStoredBookArchive } = await import("../src/lib/translation/stored-book-adapter.mjs");
  const source = new JSZip();
  source.file("[Content_Types].xml", "<Types/>");
  source.file("xl/workbook.xml", "<workbook/>");
  source.file("xl/_rels/workbook.xml.rels", "<Relationships/>");
  source.file("xl/sharedStrings.xml", "<sst><si><t>Quarterly report</t></si></sst>");
  source.file("xl/worksheets/sheet1.xml", '<worksheet><sheetData><row><c r="A1" t="s"><v>0</v></c></row></sheetData></worksheet>');
  const bytes = await source.generateAsync({ type: "uint8array" });
  const originalBlob = new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  const originalBook = {
    id: "source-xlsx",
    title: "Quarterly report",
    author: "Finance",
    fileFormat: "xlsx",
    progress: 0,
  };
  const originalBytes = await originalBlob.arrayBuffer();

  const translated = await translateStoredBookArchive(
    originalBook,
    originalBlob,
    "fr",
    async (items) => items.map((item) => item === "Quarterly report" ? "Rapport trimestriel" : item),
  );

  assert.notEqual(translated.id, originalBook.id);
  assert.equal(translated.translationSourceId, originalBook.id);
  assert.equal(translated.translationLanguage, "fr");
  assert.equal(translated.fileFormat, "xlsx");
  assert.ok(translated.fileBlob instanceof Blob);
  assert.equal(translated.fileBlob.type, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  assert.deepEqual(await originalBlob.arrayBuffer(), originalBytes);
  const output = await readZip(new Uint8Array(await translated.fileBlob.arrayBuffer()));
  assert.match(await output.file("xl/sharedStrings.xml").async("string"), /Rapport trimestriel/);
});


test("FB2 translation changes readable book text but preserves metadata, binary cover and XML structure", async () => {
  const source = '<?xml version="1.0" encoding="UTF-8"?>' +
    '<FictionBook xmlns="http://www.gribuser.ru/xml/fictionbook/2.0">' +
    '<description><title-info><book-title>My Book</book-title><author><first-name>Jane</first-name><last-name>Writer</last-name></author><lang>en</lang></title-info></description>' +
    '<body><section><title><p>Chapter One</p></title><p>Hello world.</p><annotation><p>Short summary.</p></annotation></section></body>' +
    '<binary id="cover" content-type="image/png">AAECAwQ=</binary></FictionBook>';
  const original = new TextEncoder().encode(source);
  const before = original.slice();
  const result = await translateFb2Document(fileFrom(original, "story.fb2"), async (items) => items.map((item) => ({
    "My Book": "Mon livre",
    "Chapter One": "Chapitre un",
    "Hello world.": "Bonjour le monde.",
    "Short summary.": "Résumé court.",
  })[item] ?? item));
  const output = new TextDecoder().decode(result.bytes);
  assert.equal(result.filename, "story.translated.fb2");
  assert.equal(result.translatedBlocks, 4);
  assert.deepEqual(original, before);
  assert.match(output, /<book-title>Mon livre<\/book-title>/);
  assert.match(output, /<first-name>Jane<\/first-name>/);
  assert.match(output, /<last-name>Writer<\/last-name>/);
  assert.match(output, /<lang>en<\/lang>/);
  assert.match(output, /<p>Chapitre un<\/p>/);
  assert.match(output, /<p>Bonjour le monde\.<\/p>/);
  assert.match(output, /<p>Résumé court\.<\/p>/);
  assert.match(output, /<binary id="cover" content-type="image\/png">AAECAwQ=<\/binary>/);
});

test("RTF translation keeps formatting controls, metadata groups and original bytes outside translated text", async () => {
  const source = String.raw`{\rtf1\ansi\ansicpg1252{\fonttbl{\f0 Arial;}}{\info{\title Original title}}\f0 Hello {\b world}! {\*\generator Test;}}`;
  const bytes = Uint8Array.from(Array.from(source, (char) => char.charCodeAt(0)));
  const before = bytes.slice();
  const result = await translateRtfDocument(fileFrom(bytes, "story.rtf"), async (items) => items.map((item) => ({
    "Hello ": "Bonjour ",
    world: "monde",
    "! ": "! ",
  })[item] ?? item));
  const output = String.fromCharCode(...result.bytes);
  assert.equal(result.filename, "story.translated.rtf");
  assert.deepEqual(bytes, before);
  assert.match(output, /\\f0 Bonjour /);
  assert.ok(output.includes("\\b monde}"));
  assert.ok(output.includes("\\info{\\title Original title"));
  assert.ok(output.includes("\\*\\generator Test"));
  assert.match(output, /\\rtf1\\ansi/);
});

test("stored-book adapter creates independent FB2 and RTF translated copies", async () => {
  const { translateStoredBookArchive } = await import("../src/lib/translation/stored-book-adapter.mjs");
  for (const [format, source, expected, mime] of [
    ["fb2", '<?xml version="1.0" encoding="UTF-8"?><FictionBook><body><section><p>Hello FB2</p></section></body></FictionBook>', "Bonjour FB2", "application/x-fictionbook+xml"],
    ["rtf", String.raw`{\rtf1\ansi Hello RTF}`, "Bonjour RTF", "application/rtf"],
  ]) {
    const bytes = format === "fb2" ? new TextEncoder().encode(source) : Uint8Array.from(Array.from(source, (char) => char.charCodeAt(0)));
    const originalBlob = new Blob([bytes], { type: mime });
    const original = await originalBlob.arrayBuffer();
    const record = { id: "source-" + format, title: "Source", author: "Author", fileFormat: format };
    const translated = await translateStoredBookArchive(record, originalBlob, "fr", async (items) => items.map(() => expected));
    assert.notEqual(translated.id, record.id);
    assert.equal(translated.translationSourceId, record.id);
    assert.equal(translated.translationLanguage, "fr");
    assert.equal(translated.fileFormat, format);
    assert.equal(translated.fileBlob.type, mime);
    assert.deepEqual(await originalBlob.arrayBuffer(), original);
    if (format === "fb2") assert.match(new TextDecoder().decode(await translated.fileBlob.arrayBuffer()), /Bonjour FB2/);
    else assert.match(String.fromCharCode(...new Uint8Array(await translated.fileBlob.arrayBuffer())), /Bonjour RTF/);
  }
});
