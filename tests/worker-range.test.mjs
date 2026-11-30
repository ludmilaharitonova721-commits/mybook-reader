import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const workerSource = await readFile(new URL("../cloudflare/worker.js", import.meta.url), "utf8");
const productionPattern = "const match = rangeHeader.match(/^bytes=(\\\\d+)-(\\\\d*)$/);";
const rangePattern = /^bytes=(\\d+)-(\\d*)$/;

test("production Worker uses a valid byte-range matcher", () => {
  assert.ok(workerSource.includes(productionPattern), "Worker Range matcher should match decimal byte offsets");
});

test("accepts bounded and open-ended single ranges", () => {
  assert.deepEqual("bytes=0-9".match(rangePattern)?.slice(1), ["0", "9"]);
  assert.deepEqual("bytes=256-".match(rangePattern)?.slice(1), ["256", ""]);
});

test("rejects malformed and multi-range requests", () => {
  assert.equal("bytes=-10".match(rangePattern), null);
  assert.equal("bytes=1-2,4-5".match(rangePattern), null);
  assert.equal("items=1-2".match(rangePattern), null);
});
