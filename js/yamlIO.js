/**
 * Author: Sherif Fathey
 * File: js/yamlIO.js
 * Description: YAML parser and exporter module for ROS 2 Navigation 2 Virtual Layer forms. Converts shape objects to single-line YAML specifications conforming to virtual_layer_forms.yaml with section comments, POLYGON((), ...) formatting, and custom tags.
 */

function getYamlLib() {
  if (typeof window !== 'undefined' && window.jsyaml) return window.jsyaml;
  throw new Error('js-yaml library is not loaded');
}

function formatNum(val) {
  const n = Number(val);
  if (isNaN(n)) return '0';
  if (Number.isInteger(n)) return n.toString();
  return parseFloat(n.toFixed(2)).toString();
}

function parseShapesYAML(yamlText) {
  const yamlLib = getYamlLib();
  let doc = {};
  try {
    doc = yamlLib.load(yamlText) || {};
  } catch (e) {
    console.warn("YAML parse warning:", e);
  }
  const shapes = [];

  let rawForms = Array.isArray(doc.forms) ? doc.forms : [];
  if (rawForms.length === 0) {
    const matches = yamlText.match(/-\s*(CIRCLE|LINESTRING|POLYGON).*$/gm);
    if (matches) {
      rawForms = matches.map(m => m.replace(/^-\s*/, '').trim());
    }
  }

  let autoId = 1;

  for (const entry of rawForms) {
    if (typeof entry !== 'string') continue;
    const str = entry.trim();

    let cost = 254;
    let thickness = 0.1;
    let duration = null;
    let shapeId = null;

    const idMatch = str.match(/\[ID:\s*(\d+)\]/i);
    if (idMatch) shapeId = parseInt(idMatch[1], 10);

    const costMatch = str.match(/\[COST:\s*(\d+)\]/i);
    if (costMatch) cost = parseInt(costMatch[1], 10);

    const thickMatch = str.match(/\[THICKNESS:\s*([-\d.]+)\]/i);
    if (thickMatch) thickness = parseFloat(thickMatch[1]);

    const durMatch = str.match(/\[DURATION:\s*([-\d.]+)\]/i);
    if (durMatch) duration = parseFloat(durMatch[1]);

    // 1. CIRCLE(cx cy radius)
    const circleMatch = str.match(/^CIRCLE\s*\(\s*([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s*\)/i);
    if (circleMatch) {
      const assignedId = shapeId !== null ? shapeId : autoId++;
      shapes.push(makeShape({
        type: SHAPE_TYPES.CIRCLE,
        id: assignedId,
        cost,
        cx: parseFloat(circleMatch[1]),
        cy: parseFloat(circleMatch[2]),
        radius: parseFloat(circleMatch[3]),
        duration,
      }));
      if (assignedId >= autoId) autoId = assignedId + 1;
      continue;
    }

    // 2. LINESTRING(x1 y1, x2 y2, ...)
    const lineMatch = str.match(/^LINESTRING\s*\(\s*(.*?)\s*\)/i);
    if (lineMatch) {
      const ptsStr = lineMatch[1];
      const points = ptsStr.split(',').map(p => {
        const parts = p.trim().split(/\s+/).map(Number);
        return [parts[0] || 0, parts[1] || 0];
      }).filter(p => !isNaN(p[0]) && !isNaN(p[1]));

      if (points.length >= 2) {
        const assignedId = shapeId !== null ? shapeId : autoId++;
        shapes.push(makeShape({
          type: SHAPE_TYPES.LINE,
          id: assignedId,
          cost,
          points,
          thickness,
          duration,
        }));
        if (assignedId >= autoId) autoId = assignedId + 1;
      }
      continue;
    }

    // 3. POLYGON((), x1 y1, x2 y2, ...) or POLYGON(x1 y1, x2 y2, ...)
    const polyMatch = str.match(/^POLYGON\s*\(\s*(\(\s*\)\s*,\s*)?(.*?)\s*\)/i);
    if (polyMatch) {
      const isFilled = Boolean(polyMatch[1]);
      const ptsStr = polyMatch[2];
      const points = ptsStr.split(',').map(p => {
        const parts = p.trim().split(/\s+/).map(Number);
        return [parts[0] || 0, parts[1] || 0];
      }).filter(p => !isNaN(p[0]) && !isNaN(p[1]));

      if (points.length >= 3) {
        const assignedId = shapeId !== null ? shapeId : autoId++;
        shapes.push(makeShape({
          type: SHAPE_TYPES.POLYGON,
          id: assignedId,
          cost,
          points,
          filled: isFilled,
          duration,
        }));
        if (assignedId >= autoId) autoId = assignedId + 1;
      }
      continue;
    }
  }

  if (shapes.length === 0) {
    throw new Error("No valid shape definitions found in file. Supported formats: CIRCLE(x y r), LINESTRING(x1 y1, x2 y2), or POLYGON(x1 y1, x2 y2, ...)");
  }

  return shapes;
}

function exportShapesYAML(shapes) {
  const circles = [];
  const lines = [];
  const filledPolygons = [];
  const openPolygons = [];

  for (const s of shapes) {
    const costTag = s.cost !== undefined ? ` [COST:${s.cost}]` : '';
    const durTag = s.duration ? ` [DURATION:${formatNum(s.duration)}]` : '';
    const idTag = s.id !== undefined ? ` [ID:${s.id}]` : '';

    if (s.type === SHAPE_TYPES.CIRCLE) {
      const cx = formatNum(s.cx);
      const cy = formatNum(s.cy);
      const r = formatNum(s.radius);
      circles.push(`    - CIRCLE(${cx} ${cy} ${r})${costTag}${durTag}${idTag}`);
    } else if (s.type === SHAPE_TYPES.LINE) {
      const ptsStr = s.points.map(p => `${formatNum(p[0])} ${formatNum(p[1])}`).join(', ');
      const thickTag = s.thickness !== undefined ? ` [THICKNESS:${formatNum(s.thickness)}]` : '';
      lines.push(`    - LINESTRING(${ptsStr})${costTag}${thickTag}${durTag}${idTag}`);
    } else if (s.type === SHAPE_TYPES.POLYGON) {
      const ptsStr = s.points.map(p => `${formatNum(p[0])} ${formatNum(p[1])}`).join(', ');
      if (s.filled !== false) {
        filledPolygons.push(`    - POLYGON((), ${ptsStr})${costTag}${durTag}${idTag}`);
      } else {
        openPolygons.push(`    - POLYGON(${ptsStr})${costTag}${durTag}${idTag}`);
      }
    }
  }

  let yamlContent = `# config/virtual_layer_forms.yaml\n# Developed by Sherif Fathey\n\nforms:\n`;

  if (circles.length > 0) {
    yamlContent += `    # ========================================\n`;
    yamlContent += `    # CIRCLES\n`;
    yamlContent += `    # ========================================\n`;
    yamlContent += `    # Format: CIRCLE(x y radius) [COST:value] [DURATION:seconds] [ID:number]\n    \n`;
    yamlContent += circles.join('\n') + '\n\n';
  }

  if (lines.length > 0) {
    yamlContent += `    # ========================================\n`;
    yamlContent += `    # LINES\n`;
    yamlContent += `    # ========================================\n`;
    yamlContent += `    # Format: LINESTRING(x1 y1, x2 y2) [COST:value] [THICKNESS:value] [DURATION:seconds] [ID:number]\n    \n`;
    yamlContent += lines.join('\n') + '\n\n';
  }

  if (filledPolygons.length > 0) {
    yamlContent += `    # ========================================\n`;
    yamlContent += `    # FILLED POLYGONS\n`;
    yamlContent += `    # ========================================\n`;
    yamlContent += `    # Format: POLYGON((), x1 y1, x2 y2, ...) [COST:value] [DURATION:seconds] [ID:number]\n    \n`;
    yamlContent += filledPolygons.join('\n') + '\n\n';
  }

  if (openPolygons.length > 0) {
    yamlContent += `    # ========================================\n`;
    yamlContent += `    # OPEN POLYGONS (Polylines)\n`;
    yamlContent += `    # ========================================\n`;
    yamlContent += `    # Format: POLYGON(x1 y1, x2 y2, ...) [COST:value] [DURATION:seconds] [ID:number]\n    \n`;
    yamlContent += openPolygons.join('\n') + '\n\n';
  }

  return yamlContent.trim() + '\n';
}

function bindShapeFileInput(inputEl, store, { onBeforeImport, onError, onImportComplete } = {}) {
  inputEl.addEventListener('click', (e) => {
    if (typeof onBeforeImport === 'function' && !onBeforeImport()) {
      e.preventDefault();
    }
  });

  inputEl.addEventListener('change', async () => {
    const file = inputEl.files[0];
    if (!file) return;

    if (typeof onBeforeImport === 'function' && !onBeforeImport()) {
      inputEl.value = '';
      return;
    }

    try {
      const text = await file.text();
      const shapes = parseShapesYAML(text);
      let importedCount = 0;
      for (const s of shapes) {
        // Ensure unique ID so existing shapes are preserved
        if (store.get(s.id)) {
          s.id = store.nextFreeId();
        }
        store.upsert(s);
        importedCount++;
      }
      if (typeof onImportComplete === 'function') {
        onImportComplete(importedCount);
      }
    } catch (err) {
      const errorObj = (err instanceof Error) ? err : new Error(String(err));
      if (typeof onError === 'function') {
        onError(errorObj);
      } else {
        alert(errorObj.message);
      }
    } finally {
      inputEl.value = '';
    }
  });
}

function downloadShapesYAML(store, filename = 'shapes.yaml') {
  const text = exportShapesYAML(store.all());
  const blob = new Blob([text], { type: 'text/yaml' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}
