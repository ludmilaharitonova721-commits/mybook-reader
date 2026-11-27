import { copyFile, mkdir } from "node:fs/promises";
import path from "node:path";

const source = path.resolve("node_modules/pdfjs-dist/legacy/build/pdf.worker.min.mjs");
const destinationDirectory = path.resolve("public");
const destination = path.join(destinationDirectory, "pdf.worker.min.mjs");

await mkdir(destinationDirectory, { recursive: true });
await copyFile(source, destination);
console.log("Prepared local PDF.js worker:", destination);
