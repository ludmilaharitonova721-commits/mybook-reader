import test from "node:test";
import assert from "node:assert/strict";
import { analyzePdfTextBackground } from "../src/lib/translation/pdf-background-safety.mjs";

function makeImage(width, height, color = [255, 255, 255, 255]) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let offset = 0; offset < data.length; offset += 4) data.set(color, offset);
  return { width, height, data };
}

test("marks a locally uniform light background as a candidate requiring human approval", () => {
  const image = makeImage(100, 100);
  for (let y = 34; y <= 36; y += 1) {
    for (let x = 48; x <= 50; x += 1) {
      const offset = (y * image.width + x) * 4;
      image.data.set([20, 20, 20, 255], offset);
    }
  }
  const [result] = analyzePdfTextBackground(image, [
    { id: "line-1", x: 0.3, y: 0.3, width: 0.4, height: 0.1 },
  ]);
  assert.equal(result.status, "candidate-review-required");
  assert.equal(result.reason, "uniform-local-background-requires-visual-approval");
  assert.deepEqual(result.color, [255, 255, 255]);
  assert.ok(result.sampleCount > 0);
});

test("rejects textured or illustrated surroundings instead of guessing a fill color", () => {
  const image = makeImage(100, 100);
  for (let y = 26; y <= 44; y += 1) {
    for (let x = 26; x <= 74; x += 1) {
      if (x < 30 || x > 70 || y < 30 || y > 40) {
        const offset = (y * image.width + x) * 4;
        image.data.set((x + y) % 2 ? [40, 40, 40, 255] : [245, 245, 245, 255], offset);
      }
    }
  }
  const [result] = analyzePdfTextBackground(image, [
    { id: "illustrated", x: 0.3, y: 0.3, width: 0.4, height: 0.1 },
  ]);
  assert.equal(result.status, "manual-review");
  assert.equal(result.reason, "background-is-not-uniform-enough");
});

test("requires enough pixels around page-edge blocks", () => {
  const [result] = analyzePdfTextBackground(makeImage(100, 100), [
    { id: "edge", x: 0, y: 0.2, width: 0.2, height: 0.1 },
  ]);
  assert.equal(result.status, "manual-review");
  assert.equal(result.reason, "insufficient-background-samples-around-page-edge");
});

test("rejects malformed image buffers", () => {
  assert.throws(
    () => analyzePdfTextBackground({ width: 10, height: 10, data: new Uint8Array(3) }, []),
    /изображение страницы/,
  );
});

test("does not accept transparent page samples as a clean background", () => {
  const image = makeImage(100, 100);
  image.data[(27 * image.width + 27) * 4 + 3] = 0;
  const [result] = analyzePdfTextBackground(image, [
    { id: "transparent", x: 0.3, y: 0.3, width: 0.4, height: 0.1 },
  ]);
  assert.equal(result.status, "manual-review");
  assert.equal(result.reason, "transparent-background-samples");
});
