/**
 * Author: Sherif Fathey
 * File: js/mapLoader.js
 * Description: Map file parser and image decoder. Parses ROS map YAML metadata (resolution, origin, image path) and decodes PGM map image data (ASCII and Binary formats) into HTML5 Image sources for canvas rendering.
 */

function parseMapYAML(yamlText) {
  let doc = {};
  try {
    const yamlLib = (typeof window !== 'undefined' && window.jsyaml) ? window.jsyaml : (typeof jsyaml !== 'undefined' ? jsyaml : null);
    if (yamlLib && typeof yamlLib.load === 'function') {
      doc = yamlLib.load(yamlText) || {};
    }
  } catch (e) {
    console.warn('[MapLoader] js-yaml parser warning, falling back to regex parser:', e);
  }

  let resolution = Number(doc.resolution);
  if (isNaN(resolution) || resolution <= 0) {
    const m = yamlText.match(/resolution:\s*([\d.]+)/i);
    resolution = m ? (Number(m[1]) || 0.05) : 0.05;
  }

  let origin = [0, 0, 0];
  if (doc && Array.isArray(doc.origin) && doc.origin.length >= 2) {
    origin = doc.origin.map(Number);
  } else {
    const m = yamlText.match(/origin:\s*\[\s*([\d.-]+)\s*,\s*([\d.-]+)(?:\s*,\s*([\d.-]+))?\s*\]/i);
    if (m) {
      origin = [Number(m[1]) || 0, Number(m[2]) || 0, Number(m[3]) || 0];
    }
  }

  let negate = false;
  if (doc && doc.negate != null) {
    negate = !!doc.negate;
  } else {
    const m = yamlText.match(/negate:\s*(\d+|true|false)/i);
    if (m) negate = m[1] === '1' || m[1].toLowerCase() === 'true';
  }

  const meta = {
    image: (doc && doc.image) ? doc.image : '',
    resolution,
    origin,
    negate,
    occupied_thresh: (doc && doc.occupied_thresh != null) ? doc.occupied_thresh : 0.65,
    free_thresh: (doc && doc.free_thresh != null) ? doc.free_thresh : 0.196,
  };

  console.log('[MapLoader] YAML metadata parsed successfully:', meta);
  return meta;
}

function decodePGM(buffer) {
  const bytes = new Uint8Array(buffer);
  let pos = 0;

  function skipWhitespaceAndComments() {
    while (pos < bytes.length) {
      const b = bytes[pos];
      if (b === 0x20 || b === 0x09 || b === 0x0a || b === 0x0d) {
        pos++;
      } else if (b === 0x23) { // '#' comment line
        while (pos < bytes.length && bytes[pos] !== 0x0a) {
          pos++;
        }
        if (pos < bytes.length) pos++;
      } else {
        break;
      }
    }
  }

  function readNextToken() {
    skipWhitespaceAndComments();
    if (pos >= bytes.length) return '';
    const start = pos;
    while (pos < bytes.length) {
      const b = bytes[pos];
      if (b === 0x20 || b === 0x09 || b === 0x0a || b === 0x0d || b === 0x23) {
        break;
      }
      pos++;
    }
    return new TextDecoder().decode(bytes.slice(start, pos));
  }

  const magic = readNextToken();
  if (magic !== 'P5' && magic !== 'P2') {
    console.error('[MapLoader] Invalid PGM format header:', magic);
    throw new Error(`Unsupported map image format (${magic || 'Unknown'}). Expected PGM (P5 binary or P2 ASCII).`);
  }

  const width = parseInt(readNextToken(), 10);
  const height = parseInt(readNextToken(), 10);
  const maxVal = parseInt(readNextToken(), 10);

  // Single header-ending whitespace skip
  if (pos < bytes.length && (bytes[pos] === 0x20 || bytes[pos] === 0x09 || bytes[pos] === 0x0a || bytes[pos] === 0x0d)) {
    pos++;
  }

  if (isNaN(width) || isNaN(height) || width <= 0 || height <= 0) {
    console.error('[MapLoader] Invalid PGM dimensions:', { width, height });
    throw new Error('Invalid PGM map dimensions in file header.');
  }

  const totalPixels = width * height;
  const pixels = new Uint8Array(totalPixels);

  if (magic === 'P5') {
    const is16Bit = maxVal > 255;
    if (is16Bit) {
      for (let i = 0; i < totalPixels; i++) {
        if (pos + 1 < bytes.length) {
          const hi = bytes[pos];
          const lo = bytes[pos + 1];
          const val16 = (hi << 8) | lo;
          pixels[i] = Math.round((val16 / maxVal) * 255);
          pos += 2;
        } else {
          pixels[i] = 255;
        }
      }
    } else {
      const srcPixels = bytes.slice(pos, pos + totalPixels);
      pixels.set(srcPixels);
      if (srcPixels.length < totalPixels) {
        pixels.fill(255, srcPixels.length);
      }
    }
  } else {
    // P2 ASCII
    const text = new TextDecoder().decode(bytes.slice(pos));
    const vals = text.trim().split(/\s+/).map(Number).filter(n => !isNaN(n));
    const denom = maxVal || 255;
    for (let i = 0; i < totalPixels; i++) {
      if (i < vals.length) {
        pixels[i] = Math.round((vals[i] / denom) * 255);
      } else {
        pixels[i] = 255;
      }
    }
  }

  console.log(`[MapLoader] PGM header decoded successfully: Format=${magic}, Dimensions=${width}x${height}, MaxVal=${maxVal}, PixelsLoaded=${pixels.length}`);
  return { magic, width, height, pixels, maxVal: 255 };
}

function drawPGMToCanvas(ctx, pgm, negate = false) {
  const { width, height, pixels } = pgm;
  const imgData = ctx.createImageData(width, height);
  const data = imgData.data;

  for (let i = 0; i < width * height; i++) {
    let v = pixels[i];
    if (negate) v = 255 - v;
    const idx = i * 4;
    data[idx] = v;
    data[idx + 1] = v;
    data[idx + 2] = v;
    data[idx + 3] = 255;
  }
  ctx.putImageData(imgData, 0, 0);
  console.log('[MapLoader] Rendered PGM image pixels to canvas successfully.');
}

function makeMapTransform(mapMeta, width, height) {
  const ox = Number(mapMeta.origin[0]) || 0;
  const oy = Number(mapMeta.origin[1]) || 0;
  const res = Number(mapMeta.resolution) || 0.05;

  return {
    worldToPixel(x, y) {
      return {
        px: (x - ox) / res,
        py: height - (y - oy) / res,
      };
    },
    pixelToWorld(px, py) {
      return {
        x: ox + px * res,
        y: oy + (height - py) * res,
      };
    },
  };
}

async function loadMapPair(yamlFile, pgmFile) {
  if (!yamlFile) throw new Error('Please select a map.yaml configuration file.');
  if (!pgmFile) throw new Error('Please select a map .pgm image file.');

  console.log(`[MapLoader] Loading map pair: YAML="${yamlFile.name}", PGM="${pgmFile.name}"`);

  const yamlText = await yamlFile.text();
  const mapMeta = parseMapYAML(yamlText);

  const buffer = await pgmFile.arrayBuffer();
  const pgm = decodePGM(buffer);

  const width = pgm.width;
  const height = pgm.height;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;

  drawPGMToCanvas(canvas.getContext('2d'), pgm, mapMeta.negate);

  const transform = makeMapTransform(mapMeta, width, height);
  console.log(`[MapLoader] Map transform created successfully (${width}x${height} at ${mapMeta.resolution}m/px).`);

  return { mapMeta, width, height, canvas, transform };
}
