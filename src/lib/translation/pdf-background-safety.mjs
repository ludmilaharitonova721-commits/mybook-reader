function luminance(red, green, blue) {
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

function readPixel(data, width, x, y) {
  const offset = (y * width + x) * 4;
  return [data[offset], data[offset + 1], data[offset + 2], data[offset + 3]];
}

function summarizePixels(pixels) {
  if (!pixels.length) return null;
  const mean = [0, 1, 2].map((channel) =>
    pixels.reduce((total, pixel) => total + pixel[channel], 0) / pixels.length,
  );
  const deviation = [0, 1, 2].map((channel) => Math.sqrt(
    pixels.reduce((total, pixel) => total + (pixel[channel] - mean[channel]) ** 2, 0) / pixels.length,
  ));
  return {
    color: mean.map((value) => Math.max(0, Math.min(255, Math.round(value)))),
    deviation: Math.max(...deviation),
    luminance: luminance(...mean),
  };
}

/**
 * Assesses the pixels immediately around OCR/native text boxes. A candidate
 * only means the surrounding paper/background looks locally uniform; it is
 * never an automatic permission to erase source content.
 */
export function analyzePdfTextBackground(image, blocks, options = {}) {
  const { width, height, data } = image ?? {};
  if (!Number.isInteger(width) || width < 2 || !Number.isInteger(height) || height < 2 ||
      !data || data.length !== width * height * 4 || !Array.isArray(blocks)) {
    throw new TypeError("Некорректное изображение страницы для анализа фона PDF.");
  }
  const maxDeviation = Number.isFinite(options.maxDeviation) ? Math.max(1, options.maxDeviation) : 9;
  const minLuminance = Number.isFinite(options.minLuminance) ? Math.max(0, Math.min(255, options.minLuminance)) : 218;
  const maxTextCoverage = Number.isFinite(options.maxTextCoverage) ? Math.max(0, Math.min(1, options.maxTextCoverage)) : 0.34;

  return blocks.map((block) => {
    const values = [block.x, block.y, block.width, block.height];
    if (!values.every(Number.isFinite) || block.x < 0 || block.y < 0 || block.width <= 0 || block.height <= 0 ||
        block.x + block.width > 1 || block.y + block.height > 1) {
      return { id: block.id, status: "manual-review", reason: "invalid-or-out-of-page-text-box" };
    }
    const left = Math.floor(block.x * width);
    const top = Math.floor(block.y * height);
    const right = Math.min(width - 1, Math.ceil((block.x + block.width) * width));
    const bottom = Math.min(height - 1, Math.ceil((block.y + block.height) * height));
    const boxWidth = right - left;
    const boxHeight = bottom - top;
    const margin = Math.max(2, Math.ceil(boxHeight * 0.22));
    if (left - margin < 0 || top - margin < 0 || right + margin >= width || bottom + margin >= height) {
      return { id: block.id, status: "manual-review", reason: "insufficient-background-samples-around-page-edge" };
    }

    const ring = [];
    for (let y = top - margin; y <= bottom + margin; y += 1) {
      for (let x = left - margin; x <= right + margin; x += 1) {
        const inTextBox = x >= left && x <= right && y >= top && y <= bottom;
        if (inTextBox || (x !== left - margin && x !== right + margin && y !== top - margin && y !== bottom + margin)) continue;
        const pixel = readPixel(data, width, x, y);
        if (pixel[3] < 250) return { id: block.id, status: "manual-review", reason: "transparent-background-samples" };
        ring.push(pixel);
      }
    }
    const background = summarizePixels(ring);
    if (!background) return { id: block.id, status: "manual-review", reason: "no-background-samples" };

    let inkPixels = 0;
    let opaquePixels = 0;
    for (let y = top; y <= bottom; y += 1) {
      for (let x = left; x <= right; x += 1) {
        const pixel = readPixel(data, width, x, y);
        if (pixel[3] < 250) continue;
        opaquePixels += 1;
        const distance = Math.max(
          Math.abs(pixel[0] - background.color[0]),
          Math.abs(pixel[1] - background.color[1]),
          Math.abs(pixel[2] - background.color[2]),
        );
        if (distance > 42) inkPixels += 1;
      }
    }
    const textCoverage = opaquePixels ? inkPixels / opaquePixels : 1;
    const safeCandidate = background.deviation <= maxDeviation &&
      background.luminance >= minLuminance &&
      textCoverage <= maxTextCoverage &&
      boxWidth > 0 && boxHeight > 0;
    return {
      id: block.id,
      status: safeCandidate ? "candidate-review-required" : "manual-review",
      reason: safeCandidate ? "uniform-local-background-requires-visual-approval" : "background-is-not-uniform-enough",
      color: background.color,
      deviation: Number(background.deviation.toFixed(2)),
      luminance: Number(background.luminance.toFixed(2)),
      textCoverage: Number(textCoverage.toFixed(4)),
      sampleCount: ring.length,
    };
  });
}
