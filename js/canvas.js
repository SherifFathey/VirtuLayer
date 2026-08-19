/**
 * Author: Sherif Fathey
 * File: js/canvas.js
 * Description: HTML5 Canvas rendering engine for VirtuLayer. Manages viewport transformation (mouse wheel zoom & drag-to-pan), map background rendering, interactive draft shape previewing, vertex handle drawing, and high-visibility shape selection highlighting.
 */

const defaultTransform = {
  worldToPixel: (x, y) => ({ px: x, py: y }),
  pixelToWorld: (px, py) => ({ x: px, y: py }),
};

class ShapeCanvas {
  constructor(canvasEl, store, transform = defaultTransform, resolution = 0.05) {
    this.canvas = canvasEl;
    this.ctx = canvasEl.getContext('2d');
    this.store = store;
    this.rawTransform = transform || defaultTransform;
    this.resolution = resolution;

    this.mapImage = null;
    this.drawMode = null;
    this.draftPoints = [];
    this.mouseWorld = null;
    this.selectedShapeId = null;
    this.hideAllShapes = false;

    // Viewport transform (Zoom & Pan)
    this.scale = 1.0;
    this.panX = 0;
    this.panY = 0;
    this.isPanning = false;
    this.startPanX = 0;
    this.startPanY = 0;

    this.resizeCanvas();
    this._bindEvents();
    
    if (typeof ResizeObserver !== 'undefined') {
      new ResizeObserver(() => this.resizeCanvas()).observe(this.canvas.parentElement);
    } else {
      window.addEventListener('resize', () => this.resizeCanvas());
    }

    store.onChange(() => this.render());
    this.render();
  }

  resizeCanvas() {
    const parent = this.canvas.parentElement;
    if (!parent) return;
    const rect = parent.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      this.canvas.width = Math.floor(rect.width);
      this.canvas.height = Math.floor(rect.height);
      this.render();
    }
  }

  get transform() {
    const raw = this.rawTransform;
    const scale = this.scale;
    const panX = this.panX;
    const panY = this.panY;

    return {
      worldToPixel: (x, y) => {
        const p = raw.worldToPixel(x, y);
        return {
          px: p.px * scale + panX,
          py: p.py * scale + panY,
        };
      },
      pixelToWorld: (px, py) => {
        const unpX = (px - panX) / scale;
        const unpY = (py - panY) / scale;
        return raw.pixelToWorld(unpX, unpY);
      },
    };
  }

  setMapTransform(transform, resolution) {
    this.rawTransform = transform || defaultTransform;
    this.resolution = resolution || 0.05;
  }

  setMapImage(imageSource) {
    this.mapImage = imageSource;
    this.resetView();
  }

  resetView() {
    if (this.mapImage && this.mapImage.width > 0 && this.mapImage.height > 0) {
      const parentW = this.canvas.width || 800;
      const parentH = this.canvas.height || 600;

      const scaleX = (parentW * 0.88) / this.mapImage.width;
      const scaleY = (parentH * 0.88) / this.mapImage.height;
      this.scale = Math.min(scaleX, scaleY);
      if (this.scale <= 0 || !isFinite(this.scale)) this.scale = 1.0;

      this.panX = (parentW - this.mapImage.width * this.scale) / 2;
      this.panY = (parentH - this.mapImage.height * this.scale) / 2;
    } else {
      this.scale = 1.0;
      this.panX = 0;
      this.panY = 0;
    }
    this.render();
  }

  startDrawing(mode) {
    if (mode !== 'circle' && mode !== 'polygon' && mode !== 'line') {
      throw new Error('mode must be circle|polygon|line');
    }
    this.drawMode = mode;
    this.draftPoints = [];
    this.render();
    return true;
  }

  finishDrawing() {
    const points = this.draftPoints;
    const mode = this.drawMode;
    this.drawMode = null;
    this.draftPoints = [];
    this.render();
    return { mode, points };
  }

  cancelDrawing() {
    this.drawMode = null;
    this.draftPoints = [];
    this.render();
  }

  stopDrawing() {
    this.drawMode = null;
    this.draftPoints = [];
    this.render();
  }

  _bindEvents() {
    const canvas = this.canvas;

    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      const zoomFactor = e.deltaY < 0 ? 1.15 : 0.85;
      const rect = canvas.getBoundingClientRect();
      const mousePx = (e.clientX - rect.left) * (canvas.width / rect.width);
      const mousePy = (e.clientY - rect.top) * (canvas.height / rect.height);

      const newScale = Math.min(Math.max(this.scale * zoomFactor, 0.1), 25.0);
      this.panX = mousePx - (mousePx - this.panX) * (newScale / this.scale);
      this.panY = mousePy - (mousePy - this.panY) * (newScale / this.scale);
      this.scale = newScale;

      this.render();
    }, { passive: false });

    let isSpacePressed = false;
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Space' && (e.target === document.body || e.target === canvas)) {
        isSpacePressed = true;
        if (!this.isPanning) canvas.style.cursor = 'grab';
      }
    });
    window.addEventListener('keyup', (e) => {
      if (e.code === 'Space') {
        isSpacePressed = false;
        if (!this.isPanning) canvas.style.cursor = this.drawMode ? 'crosshair' : 'grab';
      }
    });

    canvas.addEventListener('mousedown', (e) => {
      if (this.drawMode === 'polygon' && e.button === 2) {
        e.preventDefault();
        canvas.dispatchEvent(new CustomEvent('shape:finish-requested'));
        return;
      }

      if (e.button === 1 || isSpacePressed || (!this.drawMode && (e.button === 0 || e.button === 2))) {
        this.isPanning = true;
        const m = this._getCanvasMouse(e);
        this.startPanX = m.x - this.panX;
        this.startPanY = m.y - this.panY;
        canvas.style.cursor = 'grabbing';
      }
    });

    canvas.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      if (this.drawMode === 'polygon' && this.draftPoints.length > 0) {
        canvas.dispatchEvent(new CustomEvent('shape:finish-requested'));
      }
    });

    canvas.addEventListener('mousemove', (e) => {
      const m = this._getCanvasMouse(e);

      if (this.isPanning) {
        this.panX = m.x - this.startPanX;
        this.panY = m.y - this.startPanY;
        this.render();
        return;
      }

      this.mouseWorld = this.transform.pixelToWorld(m.x, m.y);
      if (this.drawMode) {
        this.render();
      }
    });

    window.addEventListener('mouseup', () => {
      if (this.isPanning) {
        this.isPanning = false;
        canvas.style.cursor = isSpacePressed ? 'grab' : (this.drawMode ? 'crosshair' : 'grab');
      }
    });

    canvas.addEventListener('click', (e) => {
      if (e.button !== 0 || !this.drawMode || isSpacePressed) return;

      const { x, y } = this._eventToWorld(e);
      this.draftPoints.push([x, y]);

      // Emit live draft update event
      canvas.dispatchEvent(new CustomEvent('shape:draft-updated', {
        detail: { mode: this.drawMode, points: this.draftPoints }
      }));

      // Circle completes on 2nd point (center + edge)
      if (this.drawMode === 'circle' && this.draftPoints.length >= 2) {
        canvas.dispatchEvent(new CustomEvent('shape:circle-completed'));
      }

      // Line completes automatically on 2nd point (start + end)
      if (this.drawMode === 'line' && this.draftPoints.length >= 2) {
        canvas.dispatchEvent(new CustomEvent('shape:line-completed'));
      }

      this.render();
    });
  }

  _getCanvasMouse(e) {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: (e.clientX - rect.left) * (this.canvas.width / rect.width),
      y: (e.clientY - rect.top) * (this.canvas.height / rect.height)
    };
  }

  _eventToWorld(e) {
    const rect = this.canvas.getBoundingClientRect();
    const px = (e.clientX - rect.left) * (this.canvas.width / rect.width);
    const py = (e.clientY - rect.top) * (this.canvas.height / rect.height);
    return this.transform.pixelToWorld(px, py);
  }

  render() {
    const { ctx, canvas } = this;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    if (!this.isPanning) {
      canvas.style.cursor = this.drawMode ? 'crosshair' : 'grab';
    }

    // 1. Draw Map Backdrop
    ctx.save();
    ctx.translate(this.panX, this.panY);
    ctx.scale(this.scale, this.scale);

    if (this.mapImage) {
      ctx.drawImage(this.mapImage, 0, 0);
    } else {
      const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
      ctx.fillStyle = isDark ? '#0b0f1a' : '#f8fafc';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.strokeStyle = isDark ? 'rgba(47, 62, 86, 0.25)' : 'rgba(0, 0, 0, 0.06)';
      ctx.lineWidth = 1;
      const gridSize = 40;
      for (let x = 0; x < canvas.width; x += gridSize) {
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, canvas.height); ctx.stroke();
      }
      for (let y = 0; y < canvas.height; y += gridSize) {
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(canvas.width, y); ctx.stroke();
      }
    }
    ctx.restore();

    // 2. Draw ALL Shapes
    if (!this.hideAllShapes) {
      for (const shape of this.store.all()) {
        const isSelected = this.selectedShapeId === shape.id;
        this._drawShape(shape, isSelected);
      }
    }
    if (this.drawMode) this._drawDraft();
  }

  _drawShape(shape, isSelected = false) {
    const { ctx } = this;
    const baseLineWidth = Math.max(2.5 * Math.sqrt(this.scale), 1.5);
    ctx.lineWidth = isSelected ? baseLineWidth + 4 : baseLineWidth;

    if (shape.type === 'circle') {
      ctx.strokeStyle = isSelected ? '#ef4444' : '#a855f7';
      ctx.fillStyle = isSelected ? 'rgba(239, 68, 68, 0.45)' : 'rgba(168, 85, 247, 0.2)';
      const { px, py } = this.transform.worldToPixel(shape.cx, shape.cy);
      const rPix = (shape.radius / (this.resolution || 0.05)) * this.scale;
      ctx.beginPath();
      ctx.arc(px, py, Math.max(rPix, 2), 0, Math.PI * 2);
      ctx.stroke();
      ctx.fill();

      // Red center dot at center (cx, cy)
      ctx.beginPath();
      ctx.arc(px, py, isSelected ? 6 : 3.5, 0, Math.PI * 2);
      ctx.fillStyle = isSelected ? '#ef4444' : '#a855f7';
      ctx.fill();

      if (isSelected) {
        // White border ring for red center dot
        ctx.beginPath();
        ctx.arc(px, py, 6, 0, Math.PI * 2);
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        // White dashed highlight outline inside circle perimeter
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 6]);
        ctx.beginPath();
        ctx.arc(px, py, Math.max(rPix - 1, 1), 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    } else if (shape.type === 'polygon') {
      const isFilled = shape.filled !== false;
      ctx.strokeStyle = isSelected ? '#ef4444' : '#f97316';
      ctx.fillStyle = isSelected
        ? (isFilled ? 'rgba(239, 68, 68, 0.45)' : 'rgba(239, 68, 68, 0.25)')
        : (isFilled ? 'rgba(249, 115, 22, 0.4)' : 'rgba(249, 115, 22, 0.2)');

      const pix = shape.points.map(([x, y]) => this.transform.worldToPixel(x, y));
      ctx.beginPath();
      pix.forEach((p, i) => (i === 0 ? ctx.moveTo(p.px, p.py) : ctx.lineTo(p.px, p.py)));
      ctx.closePath();
      if (isFilled) ctx.fill();

      // Bold stroke for polygon boundary
      ctx.lineWidth = isSelected ? baseLineWidth + 4 : baseLineWidth;
      ctx.stroke();

      // Vertex dots (Bigger & prominent when selected)
      const handleRadius = isSelected ? Math.max(6.5 * Math.sqrt(this.scale), 6) : Math.max(3.5 * Math.sqrt(this.scale), 3);
      pix.forEach((p) => {
        if (isSelected) {
          ctx.beginPath();
          ctx.arc(p.px, p.py, handleRadius + 2.5, 0, Math.PI * 2);
          ctx.fillStyle = '#ffffff';
          ctx.fill();
        }
        ctx.beginPath();
        ctx.arc(p.px, p.py, handleRadius, 0, Math.PI * 2);
        ctx.fillStyle = isSelected ? '#ef4444' : '#f97316';
        ctx.fill();
      });

      // Prominent white dashed highlight outline when selected
      if (isSelected) {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2.5;
        ctx.setLineDash([6, 6]);
        ctx.beginPath();
        pix.forEach((p, i) => (i === 0 ? ctx.moveTo(p.px, p.py) : ctx.lineTo(p.px, p.py)));
        ctx.closePath();
        ctx.stroke();
        ctx.setLineDash([]);
      }
    } else if (shape.type === 'line') {
      ctx.strokeStyle = isSelected ? '#ef4444' : '#0891b2';
      ctx.fillStyle = isSelected ? 'rgba(239, 68, 68, 0.45)' : 'rgba(8, 145, 178, 0.2)';
      const pix = shape.points.map(([x, y]) => this.transform.worldToPixel(x, y));

      const thickMeters = Number(shape.thickness || 0.1);
      const thickPix = (thickMeters / (this.resolution || 0.05)) * this.scale;
      ctx.lineWidth = Math.max(thickPix, isSelected ? 6 : 3);

      ctx.beginPath();
      pix.forEach((p, i) => (i === 0 ? ctx.moveTo(p.px, p.py) : ctx.lineTo(p.px, p.py)));
      ctx.stroke();

      ctx.fillStyle = isSelected ? '#ffffff' : '#0891b2';
      pix.forEach((p) => {
        ctx.beginPath();
        ctx.arc(p.px, p.py, Math.max((thickPix / 2), isSelected ? 5 : 3), 0, Math.PI * 2);
        ctx.fill();
      });

      if (isSelected) {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2.5;
        ctx.setLineDash([6, 6]);
        ctx.beginPath();
        pix.forEach((p, i) => (i === 0 ? ctx.moveTo(p.px, p.py) : ctx.lineTo(p.px, p.py)));
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }

    this._drawLabel(shape);
  }

  _drawLabel(shape) {
    const { ctx } = this;
    const anchor = shape.type === 'circle'
      ? this.transform.worldToPixel(shape.cx, shape.cy)
      : this.transform.worldToPixel(...shape.points[0]);

    const text = `#${shape.id} (${shape.type}, cost:${shape.cost})`;
    ctx.font = '500 11px "JetBrains Mono", monospace';
    const textWidth = ctx.measureText(text).width;

    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';

    ctx.fillStyle = isDark ? 'rgba(17, 26, 46, 0.94)' : 'rgba(255, 255, 255, 0.92)';
    ctx.beginPath();
    ctx.roundRect(anchor.px + 6, anchor.py - 18, textWidth + 10, 18, 4);
    ctx.fill();
    ctx.strokeStyle = isDark ? 'rgba(47, 62, 86, 0.5)' : 'rgba(0, 0, 0, 0.12)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = isDark ? '#ffffff' : '#0f172a';
    ctx.fillText(text, anchor.px + 11, anchor.py - 5);
  }

  _drawDraft() {
    const { ctx } = this;
    if (this.draftPoints.length === 0) return;

    if (this.drawMode === 'circle') {
      const center = this.draftPoints[0];
      const { px, py } = this.transform.worldToPixel(center[0], center[1]);
      
      let radius = 1.0;
      if (this.draftPoints.length >= 2) {
        const edge = this.draftPoints[1];
        radius = Math.hypot(edge[0] - center[0], edge[1] - center[1]);
      } else if (this.mouseWorld) {
        radius = Math.hypot(this.mouseWorld.x - center[0], this.mouseWorld.y - center[1]);
      }

      const rPix = (radius / (this.resolution || 0.05)) * this.scale;

      ctx.strokeStyle = '#a855f7';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.arc(px, py, Math.max(rPix, 2), 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.beginPath();
      ctx.arc(px, py, 4, 0, Math.PI * 2);
      ctx.fillStyle = '#a855f7';
      ctx.fill();
      return;
    }

    if (this.drawMode === 'polygon') {
      const orangeMain = '#f97316';
      const orangeDashed = '#fb923c';
      const orangeGlow = 'rgba(249, 115, 22, 0.18)';

      const pix = this.draftPoints.map(([x, y]) => this.transform.worldToPixel(x, y));
      let mousePx = null;
      if (this.mouseWorld) {
        mousePx = this.transform.worldToPixel(this.mouseWorld.x, this.mouseWorld.y);
      }

      const pathPoints = [...pix];
      if (mousePx) {
        pathPoints.push(mousePx);
      }

      // Fill draft polygon preview
      if (pathPoints.length >= 3) {
        ctx.fillStyle = orangeGlow;
        ctx.beginPath();
        pathPoints.forEach((p, i) => (i === 0 ? ctx.moveTo(p.px, p.py) : ctx.lineTo(p.px, p.py)));
        ctx.closePath();
        ctx.fill();
      }

      // 1. Main orange dashed line along path
      ctx.strokeStyle = orangeMain;
      ctx.lineWidth = 2.5;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      pathPoints.forEach((p, i) => (i === 0 ? ctx.moveTo(p.px, p.py) : ctx.lineTo(p.px, p.py)));
      ctx.stroke();

      // 2. DASHED ORANGE CLOSING LINE: Connect last point (or mouse position) back to first point!
      if (pathPoints.length >= 2 && pix.length >= 1) {
        const firstPt = pix[0];
        const lastPt = pathPoints[pathPoints.length - 1];
        ctx.strokeStyle = orangeDashed;
        ctx.lineWidth = 2;
        ctx.setLineDash([5, 5]);
        ctx.beginPath();
        ctx.moveTo(lastPt.px, lastPt.py);
        ctx.lineTo(firstPt.px, firstPt.py);
        ctx.stroke();
      }

      ctx.setLineDash([]);

      // Draw vertex dots for placed points
      for (const p of pix) {
        ctx.beginPath();
        ctx.arc(p.px, p.py, 5, 0, Math.PI * 2);
        ctx.fillStyle = orangeMain;
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      // Mouse cursor dot
      if (mousePx) {
        ctx.beginPath();
        ctx.arc(mousePx.px, mousePx.py, 4, 0, Math.PI * 2);
        ctx.fillStyle = '#fdba74';
        ctx.fill();
      }
      return;
    }

    // Line drawing draft mode (Cyan)
    const pix = this.draftPoints.map(([x, y]) => this.transform.worldToPixel(x, y));
    let mousePx = null;
    if (this.mouseWorld) {
      mousePx = this.transform.worldToPixel(this.mouseWorld.x, this.mouseWorld.y);
    }

    const linePoints = [...pix];
    if (mousePx && pix.length === 1) {
      linePoints.push(mousePx);
    }

    const draftThickMeters = Number(this.draftThickness || 0.1);
    const draftThickPix = (draftThickMeters / (this.resolution || 0.05)) * this.scale;

    ctx.strokeStyle = '#0891b2';
    ctx.lineWidth = Math.max(draftThickPix, 3);
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    linePoints.forEach((p, i) => (i === 0 ? ctx.moveTo(p.px, p.py) : ctx.lineTo(p.px, p.py)));
    ctx.stroke();
    ctx.setLineDash([]);

    for (const p of pix) {
      ctx.beginPath();
      ctx.arc(p.px, p.py, 5, 0, Math.PI * 2);
      ctx.fillStyle = '#0891b2';
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    if (mousePx) {
      ctx.beginPath();
      ctx.arc(mousePx.px, mousePx.py, 4, 0, Math.PI * 2);
      ctx.fillStyle = '#22d3ee';
      ctx.fill();
    }
  }
}
