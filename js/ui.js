/**
 * Author: Sherif Fathey
 * File: js/ui.js
 * Description: Main User Interface controller and event coordinator. Handles active shape tool switching, form data binding, shape store synchronization, real-time table rendering, search query filtering, undo/redo history management, duplicate ID validation, and keyboard shortcuts.
 */

class HistoryManager {
  constructor(store, onStateChange) {
    this.store = store;
    this.undoStack = [];
    this.redoStack = [];
    this.onStateChange = onStateChange;

    this.recordState();
  }

  recordState() {
    const snapshot = JSON.parse(JSON.stringify(this.store.all()));
    if (this.undoStack.length > 0) {
      const last = JSON.stringify(this.undoStack[this.undoStack.length - 1]);
      if (last === JSON.stringify(snapshot)) return;
    }
    this.undoStack.push(snapshot);
    this.redoStack = [];
    this._notify();
  }

  undo() {
    if (this.undoStack.length <= 1) return;
    const current = this.undoStack.pop();
    this.redoStack.push(current);
    const previous = this.undoStack[this.undoStack.length - 1];
    this._loadSnapshot(previous);
    this._notify();
  }

  redo() {
    if (this.redoStack.length === 0) return;
    const next = this.redoStack.pop();
    this.undoStack.push(next);
    this._loadSnapshot(next);
    this._notify();
  }

  _loadSnapshot(snapshot) {
    this.store._shapes.clear();
    for (const shape of snapshot) {
      this.store._shapes.set(shape.id, shape);
    }
    this.store._notify();
  }

  canUndo() {
    return this.undoStack.length > 1;
  }

  canRedo() {
    return this.redoStack.length > 0;
  }

  _notify() {
    if (typeof this.onStateChange === 'function') {
      this.onStateChange(this.canUndo(), this.canRedo());
    }
  }
}

function initUI() {
  const store = new ShapeStore();
  const canvasEl = document.getElementById('map-canvas');
  const canvasStatusEl = document.getElementById('canvas-status');
  const drawingIndicatorEl = document.getElementById('drawing-indicator');
  const drawingModeTextEl = document.getElementById('drawing-mode-text');
  const shapesCountEl = document.getElementById('shapes-count');

  const undoBtn = document.getElementById('undo-btn');
  const redoBtn = document.getElementById('redo-btn');
  const resetViewBtn = document.getElementById('reset-view-btn');
  
  const drawCircleBtn = document.getElementById('draw-circle-btn');
  const drawPolygonBtn = document.getElementById('draw-polygon-btn');
  const drawLineBtn = document.getElementById('draw-line-btn');

  const geometryTitle = document.getElementById('geometry-title');
  const pointsInput = document.getElementById('form-points');
  const thicknessInputGroup = document.getElementById('thickness-input-group');
  const filledInputGroup = document.getElementById('filled-input-group');

  let currentResolution = 0.05;
  let activeShapeType = null;
  let selectedShapeId = null;
  let editingShapeId = null;
  let hideAllShapes = false;

  const shapeCanvas = new ShapeCanvas(canvasEl, store, null, currentResolution);

  // --- Theme Toggle Controller -------------------------------------------
  const themeToggleBtn = document.getElementById('theme-toggle-btn');
  const themeSunIcon = document.getElementById('theme-sun-icon');
  const themeMoonIcon = document.getElementById('theme-moon-icon');
  const themeBtnText = document.getElementById('theme-btn-text');

  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('theme', theme);
    if (themeSunIcon && themeMoonIcon && themeBtnText) {
      if (theme === 'dark') {
        themeSunIcon.classList.remove('hidden');
        themeMoonIcon.classList.add('hidden');
        themeBtnText.textContent = 'Dark';
      } else {
        themeSunIcon.classList.add('hidden');
        themeMoonIcon.classList.remove('hidden');
        themeBtnText.textContent = 'Light';
      }
    }
    if (shapeCanvas) shapeCanvas.render();
  }

  const savedTheme = localStorage.getItem('theme') || 'dark';
  applyTheme(savedTheme);

  if (themeToggleBtn) {
    themeToggleBtn.addEventListener('click', () => {
      const currentTheme = document.documentElement.getAttribute('data-theme');
      const newTheme = currentTheme === 'dark' ? 'light' : 'dark';
      applyTheme(newTheme);
    });
  }

  // --- Active Tool Selection System ---------------------------------------
  function convertGeometryForType(currentVal, targetType) {
    if (!targetType) return '';
    let isCircle = false;
    let isPoints = false;
    let pts = [];
    let circleObj = null;

    if (currentVal) {
      try {
        if (currentVal.startsWith('{')) {
          circleObj = JSON.parse(currentVal);
          if (circleObj && circleObj.cx != null && circleObj.cy != null && circleObj.radius != null) {
            isCircle = true;
          }
        } else if (currentVal.startsWith('[')) {
          const arr = JSON.parse(currentVal);
          if (Array.isArray(arr) && arr.length > 0) {
            if (typeof arr[0] === 'number' && arr.length >= 3) {
              circleObj = { cx: arr[0], cy: arr[1], radius: arr[2] };
              isCircle = true;
            } else if (Array.isArray(arr[0])) {
              pts = arr;
              isPoints = true;
            }
          }
        } else {
          const parts = currentVal.split(/\s+/).map(Number).filter(n => !isNaN(n));
          if (parts.length >= 3) {
            circleObj = { cx: parts[0], cy: parts[1], radius: parts[2] };
            isCircle = true;
          }
        }
      } catch (e) {}
    }

    if (targetType === 'circle') {
      if (isCircle && circleObj) {
        return JSON.stringify({ cx: Number(Number(circleObj.cx).toFixed(2)), cy: Number(Number(circleObj.cy).toFixed(2)), radius: Number(Number(circleObj.radius).toFixed(2)) });
      }
      if (isPoints && pts.length > 0) {
        const sumX = pts.reduce((acc, p) => acc + Number(p[0]), 0);
        const sumY = pts.reduce((acc, p) => acc + Number(p[1]), 0);
        const cx = Number((sumX / pts.length).toFixed(2));
        const cy = Number((sumY / pts.length).toFixed(2));
        const maxR = pts.reduce((acc, p) => Math.max(acc, Math.hypot(Number(p[0]) - cx, Number(p[1]) - cy)), 0);
        const radius = Number((maxR > 0 ? maxR : 1.0).toFixed(2));
        return JSON.stringify({ cx, cy, radius });
      }
      return '';
    } else if (targetType === 'line') {
      if (isPoints && pts.length >= 2) {
        return JSON.stringify(pts.slice(0, 2).map(p => [Number(Number(p[0]).toFixed(2)), Number(Number(p[1]).toFixed(2))]));
      }
      if (isCircle && circleObj) {
        const cx = Number(circleObj.cx);
        const cy = Number(circleObj.cy);
        const r = Number(circleObj.radius) || 1.0;
        return JSON.stringify([
          [Number((cx - r).toFixed(2)), Number(cy.toFixed(2))],
          [Number((cx + r).toFixed(2)), Number(cy.toFixed(2))]
        ]);
      }
      if (isPoints && pts.length === 1) {
        return JSON.stringify([
          [Number(Number(pts[0][0]).toFixed(2)), Number(Number(pts[0][1]).toFixed(2))],
          [Number((Number(pts[0][0]) + 1.0).toFixed(2)), Number(Number(pts[0][1]).toFixed(2))]
        ]);
      }
      return '';
    } else if (targetType === 'polygon') {
      if (isPoints && pts.length >= 3) {
        return JSON.stringify(pts.map(p => [Number(Number(p[0]).toFixed(2)), Number(Number(p[1]).toFixed(2))]));
      }
      if (isPoints && pts.length === 2) {
        const p1 = [Number(Number(pts[0][0]).toFixed(2)), Number(Number(pts[0][1]).toFixed(2))];
        const p2 = [Number(Number(pts[1][0]).toFixed(2)), Number(Number(pts[1][1]).toFixed(2))];
        const midX = (p1[0] + p2[0]) / 2;
        const midY = (p1[1] + p2[1]) / 2;
        const p3 = [Number(midX.toFixed(2)), Number((midY + 1.0).toFixed(2))];
        return JSON.stringify([p1, p2, p3]);
      }
      if (isCircle && circleObj) {
        const cx = Number(circleObj.cx);
        const cy = Number(circleObj.cy);
        const r = Number(circleObj.radius) || 1.0;
        return JSON.stringify([
          [Number((cx - r).toFixed(2)), Number((cy - r).toFixed(2))],
          [Number((cx + r).toFixed(2)), Number((cy - r).toFixed(2))],
          [Number((cx + r).toFixed(2)), Number((cy + r).toFixed(2))],
          [Number((cx - r).toFixed(2)), Number((cy + r).toFixed(2))]
        ]);
      }
      return '';
    }
    return currentVal || '';
  }

  function setActiveShapeType(type) {
    activeShapeType = type;
    if (drawCircleBtn) drawCircleBtn.classList.toggle('active', type === 'circle');
    if (drawPolygonBtn) drawPolygonBtn.classList.toggle('active', type === 'polygon');
    if (drawLineBtn) drawLineBtn.classList.toggle('active', type === 'line');

    if (thicknessInputGroup) {
      thicknessInputGroup.classList.toggle('hidden', type !== 'line');
    }
    if (filledInputGroup) {
      filledInputGroup.classList.toggle('hidden', type !== 'polygon');
    }

    const typeFieldset = document.querySelector('.type-fieldset');
    if (typeFieldset) {
      typeFieldset.classList.remove('active-polygon', 'active-circle', 'active-line');
      if (type) {
        void typeFieldset.offsetWidth; // Restart CSS animation
        typeFieldset.classList.add(`active-${type}`);
      }
    }

    if (geometryTitle) {
      if (type) {
        geometryTitle.textContent = `Active Tool: ${type.toUpperCase()} Geometry`;
      } else {
        geometryTitle.textContent = 'Select a Shape Tool';
      }
    }
    if (pointsInput) {
      if (type) {
        pointsInput.value = convertGeometryForType(pointsInput.value, type);
      } else if (editingShapeId === null) {
        pointsInput.value = '';
      }
      if (type === 'circle') {
        pointsInput.placeholder = '{"cx":2.0, "cy":1.0, "radius":1.0} or 2.0 1.0 1.0';
      } else if (type === 'polygon' || type === 'line') {
        pointsInput.placeholder = '[[0,0],[1,0],[1,1]]';
      } else {
        pointsInput.placeholder = 'Select Circle, Polygon or Line tool above';
      }
    }
  }

  setActiveShapeType(null);

  // --- Reset View Button ---------------------------------------------------
  if (resetViewBtn) {
    resetViewBtn.addEventListener('click', () => shapeCanvas.resetView());
  }

  // --- Real-time Draft Points Update in Form Input -------------------------
  canvasEl.addEventListener('shape:draft-updated', (e) => {
    const { mode, points } = e.detail;
    if (!pointsInput) return;

    if (mode === 'circle') {
      if (points.length >= 1) {
        const center = points[0];
        let radius = 0;
        if (points.length >= 2) {
          radius = Math.hypot(points[1][0] - center[0], points[1][1] - center[1]);
        }
        pointsInput.value = JSON.stringify({
          cx: Number(center[0].toFixed(2)),
          cy: Number(center[1].toFixed(2)),
          radius: Number(radius.toFixed(2))
        });
      }
    } else {
      const roundedPoints = points.map(p => [Number(p[0].toFixed(2)), Number(p[1].toFixed(2))]);
      pointsInput.value = JSON.stringify(roundedPoints);
    }
  });

  // --- History & Undo / Redo System ---------------------------------------
  const historyMgr = new HistoryManager(store, (canUndo, canRedo) => {
    if (undoBtn) undoBtn.disabled = !canUndo;
    if (redoBtn) redoBtn.disabled = !canRedo;
  });

  function performUndo() {
    if (historyMgr.canUndo()) {
      historyMgr.undo();
      showToastNotification({
        title: 'Undo Performed',
        message: 'Reverted to previous shape state.',
        type: 'info'
      });
    }
  }

  function performRedo() {
    if (historyMgr.canRedo()) {
      historyMgr.redo();
      showToastNotification({
        title: 'Redo Performed',
        message: 'Restored shape state.',
        type: 'info'
      });
    }
  }

  if (undoBtn) undoBtn.addEventListener('click', performUndo);
  if (redoBtn) redoBtn.addEventListener('click', performRedo);

  // Global Keyboard Shortcuts (Ctrl+Z / Ctrl+Y / Ctrl+Shift+Z)
  document.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' || e.target.tagName === 'TEXTAREA') return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      if (e.shiftKey) {
        performRedo();
      } else {
        performUndo();
      }
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
      e.preventDefault();
      performRedo();
    }
  });

  // --- Map file loading ---------------------------------------------------
  const mapYamlInput = document.getElementById('map-yaml-input');
  const mapPgmInput = document.getElementById('map-pgm-input');
  const loadMapBtn = document.getElementById('load-map-btn');

  async function executeMapLoad(isAuto = false) {
    let yamlFile = mapYamlInput ? mapYamlInput.files[0] : null;
    let pgmFile = mapPgmInput ? mapPgmInput.files[0] : null;

    if (!yamlFile && !pgmFile) {
      if (!isAuto) {
        console.warn('[UI] Load Map attempted with no files selected.');
        showToastNotification({
          title: 'Files Missing',
          message: 'Please select both map.yaml and matching .pgm map files.',
          type: 'warning'
        });
      }
      return;
    }

    // Auto-detect and swap if inputs were reversed by mistake
    if (yamlFile && yamlFile.name.toLowerCase().endsWith('.pgm')) {
      if (pgmFile && (pgmFile.name.toLowerCase().endsWith('.yaml') || pgmFile.name.toLowerCase().endsWith('.yml'))) {
        console.log('[UI] Swapping reversed file selections automatically.');
        const temp = yamlFile;
        yamlFile = pgmFile;
        pgmFile = temp;
      }
    }

    if (!yamlFile || !pgmFile) {
      if (!isAuto) {
        console.warn('[UI] Load Map attempted with incomplete files:', { yamlFile: yamlFile?.name, pgmFile: pgmFile?.name });
        showToastNotification({
          title: 'Files Incomplete',
          message: 'Please select both map.yaml and matching .pgm files.',
          type: 'warning'
        });
      }
      return;
    }

    try {
      console.log(`[UI] Processing map pair ${isAuto ? '(Auto-Load)' : '(Manual Click)'}: "${yamlFile.name}" and "${pgmFile.name}"`);
      const { mapMeta, width, height, canvas: mapCanvas, transform } = await loadMapPair(yamlFile, pgmFile);
      currentResolution = mapMeta.resolution;

      shapeCanvas.setMapTransform(transform, currentResolution);
      shapeCanvas.setMapImage(mapCanvas);
      
      if (canvasStatusEl) {
        canvasStatusEl.className = 'status-pill status-active';
        canvasStatusEl.textContent = `Map Loaded: ${width}×${height} (${currentResolution}m/px)`;
      }

      if (loadMapBtn) {
        loadMapBtn.disabled = true;
      }

      console.log(`[UI] Map loaded successfully: ${width}x${height} at ${currentResolution}m/px.`);
      showToastNotification({
        title: 'Map Loaded Successfully',
        message: `Loaded map image ${width}×${height} at ${currentResolution}m/px resolution.`,
        type: 'success'
      });
    } catch (err) {
      if (loadMapBtn) loadMapBtn.disabled = false;
      console.error('[UI] Error loading map:', err);
      showToastNotification({
        title: 'Map Load Error',
        message: err.message || 'Failed to parse map file.',
        type: 'warning'
      });
    }
  }

  // Auto-trigger map load when both file inputs have selected files
  function checkAndAutoLoadMap() {
    if (loadMapBtn) loadMapBtn.disabled = false;
    const yamlFile = mapYamlInput ? mapYamlInput.files[0] : null;
    const pgmFile = mapPgmInput ? mapPgmInput.files[0] : null;
    if (yamlFile && pgmFile) {
      executeMapLoad(true);
    }
  }

  if (mapYamlInput) mapYamlInput.addEventListener('change', checkAndAutoLoadMap);
  if (mapPgmInput) mapPgmInput.addEventListener('change', checkAndAutoLoadMap);

  if (loadMapBtn) {
    loadMapBtn.addEventListener('click', () => executeMapLoad(false));
  }

  // --- Live Line Thickness Input Controller ---------------------------------
  const thicknessInput = document.getElementById('form-thickness');
  if (thicknessInput) {
    thicknessInput.addEventListener('input', () => {
      const val = parseFloat(thicknessInput.value);
      if (isNaN(val) || val <= 0) return;

      if (editingShapeId !== null) {
        const shape = store.get(editingShapeId);
        if (shape && shape.type === 'line') {
          shape.thickness = val;
          store.upsert(shape);
        }
      } else {
        shapeCanvas.draftThickness = val;
        shapeCanvas.render();
      }
    });
  }

  // --- Selection & Visibility Controller ----------------------------------


  const isolatedBadge = document.getElementById('isolated-badge');
  const showAllShapesBtn = document.getElementById('show-all-shapes-btn');
  const showAllIcon = document.getElementById('show-all-icon');
  const hideAllIcon = document.getElementById('hide-all-icon');
  const showAllText = document.getElementById('show-all-text');

  const formHeaderText = document.getElementById('form-header-text');
  const submitBtnText = document.getElementById('submit-btn-text');
  const cancelEditBtn = document.getElementById('cancel-edit-btn');

  function updateVisibilityState() {
    shapeCanvas.selectedShapeId = selectedShapeId;
    shapeCanvas.hideAllShapes = hideAllShapes;
    shapeCanvas.render();

    if (hideAllShapes) {
      if (isolatedBadge) {
        isolatedBadge.classList.remove('hidden');
        isolatedBadge.textContent = 'All Shapes Hidden';
      }
      if (showAllIcon) showAllIcon.classList.remove('hidden');
      if (hideAllIcon) hideAllIcon.classList.add('hidden');
      if (showAllText) showAllText.textContent = 'Show All';
    } else if (selectedShapeId !== null) {
      if (isolatedBadge) {
        isolatedBadge.classList.remove('hidden');
        isolatedBadge.textContent = `Showing #${selectedShapeId} `;
      }
      if (showAllIcon) showAllIcon.classList.remove('hidden');
      if (hideAllIcon) hideAllIcon.classList.add('hidden');
      if (showAllText) showAllText.textContent = 'Show All';
    } else {
      if (isolatedBadge) isolatedBadge.classList.add('hidden');
      if (showAllIcon) showAllIcon.classList.add('hidden');
      if (hideAllIcon) hideAllIcon.classList.remove('hidden');
      if (showAllText) showAllText.textContent = 'Hide All';
    }

    renderTable(store.all());
  }

  function setSelectedShape(id) {
    selectedShapeId = id;
    hideAllShapes = false;
    updateVisibilityState();
  }

  if (showAllShapesBtn) {
    showAllShapesBtn.addEventListener('click', () => {
      if (selectedShapeId !== null) {
        selectedShapeId = null;
        hideAllShapes = false;
      } else if (!hideAllShapes) {
        hideAllShapes = true;
      } else {
        hideAllShapes = false;
      }
      updateVisibilityState();
    });
  }

  // --- Centered Popup Modal Controller -----------------------------------
  const shapeModal = document.getElementById('shape-modal');
  const modalHeading = document.getElementById('modal-heading');
  const modalSubtitle = document.getElementById('modal-subtitle');
  const modalCloseBtn = document.getElementById('modal-close-btn');
  const modalCancelBtn = document.getElementById('modal-cancel-btn');
  const modalConfirmBtn = document.getElementById('modal-confirm-btn');
  const modalConfirmText = document.getElementById('modal-confirm-text');
  const modalTypeCards = document.querySelectorAll('.shape-type-card');

  let modalSelectedType = 'circle';
  let modalTargetShape = null;

  modalTypeCards.forEach(card => {
    card.addEventListener('click', () => {
      modalTypeCards.forEach(c => c.classList.remove('active'));
      card.classList.add('active');
      modalSelectedType = card.dataset.type;
    });
  });

  function openShapeModal(targetShape = null) {
    modalTargetShape = targetShape;
    if (targetShape) {
      if (modalHeading) modalHeading.textContent = `Edit Shape #${targetShape.id}`;
      if (modalSubtitle) modalSubtitle.textContent = `Select shape type for shape #${targetShape.id} or confirm to start editing & drawing:`;
      if (modalConfirmText) modalConfirmText.textContent = 'Edit & Start Drawing';
      modalSelectedType = targetShape.type;
    } else {
      if (modalHeading) modalHeading.textContent = 'Select Shape Type';
      if (modalSubtitle) modalSubtitle.textContent = 'Select shape type to configure parameters and start drawing on map:';
      if (modalConfirmText) modalConfirmText.textContent = 'Start Drawing';
      modalSelectedType = activeShapeType;
    }

    modalTypeCards.forEach(card => {
      card.classList.toggle('active', card.dataset.type === modalSelectedType);
    });

    if (shapeModal) shapeModal.classList.remove('hidden');
  }

  function closeShapeModal() {
    if (shapeModal) shapeModal.classList.add('hidden');
    modalTargetShape = null;
  }

  if (modalCloseBtn) modalCloseBtn.addEventListener('click', closeShapeModal);
  if (modalCancelBtn) modalCancelBtn.addEventListener('click', closeShapeModal);

  if (modalConfirmBtn) {
    modalConfirmBtn.addEventListener('click', () => {
      const selectedType = modalSelectedType;
      const editingObj = modalTargetShape;
      closeShapeModal();

      if (!checkMapLoaded()) {
        setActiveShapeType(null);
        return;
      }

      setActiveShapeType(selectedType);

      if (editingObj) {
        startEditingShape(editingObj);
        setActiveShapeType(selectedType);
      }

      // Activate canvas drawing tool for chosen type
      const started = shapeCanvas.startDrawing(selectedType);
      if (started && drawingIndicatorEl) {
        drawingIndicatorEl.classList.remove('hidden');
        if (selectedType === 'circle') {
          drawingModeTextEl.textContent = 'Click center, then click radius edge on map';
        } else if (selectedType === 'polygon') {
          drawingModeTextEl.textContent = 'Drawing Polygon... Click canvas vertices, Right-Click mouse or Save to finish';
        } else {
          drawingModeTextEl.textContent = 'Click 1st point (Start), then click 2nd point (End)';
        }
      }
    });
  }

  // --- Centered Delete Confirmation Modal Controller ---------------------
  const deleteModal = document.getElementById('delete-modal');
  const deleteModalText = document.getElementById('delete-modal-text');
  const deleteModalCloseX = document.getElementById('delete-modal-close-x');
  const deleteModalNoBtn = document.getElementById('delete-modal-no-btn');
  const deleteModalYesBtn = document.getElementById('delete-modal-yes-btn');
  let pendingDeleteId = null;

  function openDeleteModal(shape) {
    pendingDeleteId = shape.id;
    if (deleteModalText) {
      const typeStr = shape.type ? shape.type.toUpperCase() : 'SHAPE';
      deleteModalText.textContent = `Are you sure you want to delete ${typeStr} Shape #${shape.id} from your workspace?`;
    }
    if (deleteModal) deleteModal.classList.remove('hidden');
  }

  function closeDeleteModal() {
    if (deleteModal) deleteModal.classList.add('hidden');
    pendingDeleteId = null;
  }

  if (deleteModalCloseX) deleteModalCloseX.addEventListener('click', closeDeleteModal);
  if (deleteModalNoBtn) deleteModalNoBtn.addEventListener('click', closeDeleteModal);

  if (deleteModalYesBtn) {
    deleteModalYesBtn.addEventListener('click', () => {
      if (pendingDeleteId !== null) {
        const idToDelete = pendingDeleteId;
        const targetShape = store.get(idToDelete);
        const typeStr = targetShape ? targetShape.type.toUpperCase() : 'Shape';

        store.remove(idToDelete);
        if (selectedShapeId === idToDelete) setSelectedShape(null);
        if (editingShapeId === idToDelete) stopEditingShape();
        historyMgr.recordState();
        closeDeleteModal();

        showToastNotification({
          title: 'Shape Deleted',
          message: `Successfully deleted ${typeStr} Shape #${idToDelete}.`,
          type: 'warning'
        });
      }
    });
  }

  // --- Edit Shape Mode Controller -----------------------------------------
  function startEditingShape(shape) {
    editingShapeId = shape.id;
    setSelectedShape(shape.id);

    const f = document.getElementById('shape-form');
    f.querySelector('#form-id').value = shape.id;
    f.querySelector('#form-cost').value = shape.cost;
    f.querySelector('#form-duration').value = shape.duration != null ? shape.duration : '';

    if (shape.type === 'circle') {
      pointsInput.value = JSON.stringify({ cx: shape.cx, cy: shape.cy, radius: shape.radius });
    } else if (shape.type === 'line') {
      pointsInput.value = JSON.stringify(shape.points);
      const thickEl = f.querySelector('#form-thickness');
      if (thickEl) thickEl.value = shape.thickness || 0.1;
    } else if (shape.type === 'polygon') {
      pointsInput.value = JSON.stringify(shape.points);
      const fillEl = f.querySelector('#form-filled');
      if (fillEl) fillEl.checked = !!shape.filled;
    }

    setActiveShapeType(shape.type);

    const positionNudgeBox = document.getElementById('position-nudge-box');
    if (positionNudgeBox) positionNudgeBox.classList.remove('hidden');

    const submitShapeBtn = document.getElementById('submit-shape-btn');
    if (submitShapeBtn) submitShapeBtn.classList.add('btn-editing');
    if (formHeaderText) formHeaderText.textContent = `Edit Shape #${shape.id}`;
    if (submitBtnText) submitBtnText.textContent = `Update Shape #${shape.id}`;
    if (cancelEditBtn) cancelEditBtn.classList.remove('hidden');
  }

  function stopEditingShape() {
    editingShapeId = null;
    document.getElementById('shape-form').reset();
    setActiveShapeType(activeShapeType);

    const positionNudgeBox = document.getElementById('position-nudge-box');
    if (positionNudgeBox) positionNudgeBox.classList.add('hidden');

    const submitShapeBtn = document.getElementById('submit-shape-btn');
    if (submitShapeBtn) submitShapeBtn.classList.remove('btn-editing');

    if (formHeaderText) formHeaderText.textContent = 'Configure Shape';
    if (submitBtnText) submitBtnText.textContent = 'Save Shape';
    if (cancelEditBtn) cancelEditBtn.classList.add('hidden');
  }

  if (cancelEditBtn) {
    cancelEditBtn.addEventListener('click', stopEditingShape);
  }

  // --- Shape YAML import/export (Save & Download) -------------------------
  bindShapeFileInput(document.getElementById('shapes-yaml-input'), store, {
    onBeforeImport: () => {
      if (!shapeCanvas.mapImage) {
        showToastNotification({
          title: 'Cannot Import Shapes',
          message: 'Please load a map pair (map.yaml & .pgm files) before importing shapes.',
          type: 'warning'
        });
        return false;
      }
      return true;
    },
    onImportComplete: (count) => {
      historyMgr.recordState();
      showToastNotification({
        title: 'Shapes Imported',
        message: `Successfully imported and added ${count} shape(s) to your workspace.`,
        type: 'success'
      });
    },
    onError: (err) => {
      const errMsg = (typeof err === 'string') ? err : (err && err.message ? err.message : String(err));
      showToastNotification({
        title: 'Import Failed',
        message: `Failed to import shapes: ${errMsg}`,
        type: 'warning'
      });
    },
  });

  document.getElementById('export-shapes-btn').addEventListener('click', () => {
    if (store.all().length === 0) {
      showToastNotification({
        title: 'No Shapes to Save',
        message: 'There are no shapes in your workspace to save. Please draw a shape on the map or import a YAML file first.',
        type: 'warning'
      });
      return;
    }
    downloadShapesYAML(store, 'shapes.yaml');
    showToastNotification({
      title: 'File Downloaded',
      message: `Successfully saved ${store.all().length} shape(s) to shapes.yaml.`,
      type: 'success'
    });
  });

  function checkMapLoaded() {
    if (!shapeCanvas.mapImage) {
      showToastNotification({
        title: 'Map Not Loaded',
        message: 'Please load a map pair (map.yaml & .pgm files) before drawing or importing shapes.',
        type: 'warning'
      });
      return false;
    }
    return true;
  }

  // --- Interactive Position & Movement Controller (D-Pad Up/Down/Left/Right) ---
  const nudgeStepInput = document.getElementById('nudge-step');
  const nudgeUpBtn = document.getElementById('nudge-up-btn');
  const nudgeDownBtn = document.getElementById('nudge-down-btn');
  const nudgeLeftBtn = document.getElementById('nudge-left-btn');
  const nudgeRightBtn = document.getElementById('nudge-right-btn');

  function nudgePosition(dx, dy) {
    const step = Number(nudgeStepInput ? nudgeStepInput.value : 0.1) || 0.1;
    const shiftX = dx * step;
    const shiftY = dy * step;

    const shape = editingShapeId !== null ? store.get(editingShapeId) : null;
    const type = shape ? shape.type : activeShapeType;

    // 1. Direct Shape Object Movement (when editing a saved shape)
    if (shape) {
      if (shape.type === 'circle') {
        const cx = Number((Number(shape.cx || 0) + shiftX).toFixed(2));
        const cy = Number((Number(shape.cy || 0) + shiftY).toFixed(2));
        const radius = Number(shape.radius || 1.0);
        
        shape.cx = cx;
        shape.cy = cy;
        store.upsert(shape);
        if (pointsInput) pointsInput.value = JSON.stringify({ cx, cy, radius });
        shapeCanvas.render();
        return;
      } else if (shape.type === 'polygon' || shape.type === 'line') {
        const pts = shape.points || [];
        const newPts = pts.map(([x, y]) => [
          Number((Number(x) + shiftX).toFixed(2)),
          Number((Number(y) + shiftY).toFixed(2))
        ]);
        shape.points = newPts;
        store.upsert(shape);
        if (pointsInput) pointsInput.value = JSON.stringify(newPts);
        shapeCanvas.render();
        return;
      }
    }

    // 2. Fallback: Form Input Parsing (when modifying input directly)
    const geomVal = pointsInput ? pointsInput.value.trim() : '';
    if (!geomVal) return;

    if (type === 'circle') {
      try {
        let obj = null;
        if (geomVal.startsWith('{')) {
          obj = JSON.parse(geomVal);
        } else if (geomVal.startsWith('[')) {
          const arr = JSON.parse(geomVal);
          obj = { cx: arr[0], cy: arr[1], radius: arr[2] };
        } else {
          const parts = geomVal.split(/\s+/).map(Number);
          if (parts.length >= 3) obj = { cx: parts[0], cy: parts[1], radius: parts[2] };
        }

        if (obj && obj.cx != null && obj.cy != null) {
          obj.cx = Number((Number(obj.cx) + shiftX).toFixed(2));
          obj.cy = Number((Number(obj.cy) + shiftY).toFixed(2));
          pointsInput.value = JSON.stringify(obj);
          shapeCanvas.render();
        }
      } catch (e) {}
    } else if (type === 'polygon' || type === 'line') {
      try {
        const pts = JSON.parse(geomVal || '[]');
        if (Array.isArray(pts) && pts.length > 0) {
          const newPts = pts.map(([x, y]) => [
            Number((Number(x) + shiftX).toFixed(2)),
            Number((Number(y) + shiftY).toFixed(2))
          ]);
          pointsInput.value = JSON.stringify(newPts);
          shapeCanvas.render();
        }
      } catch (e) {}
    }
  }

  if (nudgeUpBtn) nudgeUpBtn.addEventListener('click', () => nudgePosition(0, 1));
  if (nudgeDownBtn) nudgeDownBtn.addEventListener('click', () => nudgePosition(0, -1));
  if (nudgeLeftBtn) nudgeLeftBtn.addEventListener('click', () => nudgePosition(-1, 0));
  if (nudgeRightBtn) nudgeRightBtn.addEventListener('click', () => nudgePosition(1, 0));

  // --- Drawing Tools Setup ------------------------------------------------
  if (drawCircleBtn) {
    drawCircleBtn.addEventListener('click', () => {
      if (!checkMapLoaded()) {
        setActiveShapeType(null);
        return;
      }
      setActiveShapeType('circle');
      const started = shapeCanvas.startDrawing('circle');
      if (started && drawingIndicatorEl) {
        drawingIndicatorEl.classList.remove('hidden');
        drawingModeTextEl.textContent = 'Click center, then click radius edge on map';
      }
    });
  }

  if (drawPolygonBtn) {
    drawPolygonBtn.addEventListener('click', () => {
      if (!checkMapLoaded()) {
        setActiveShapeType(null);
        return;
      }
      setActiveShapeType('polygon');
      const started = shapeCanvas.startDrawing('polygon');
      if (started && drawingIndicatorEl) {
        drawingIndicatorEl.classList.remove('hidden');
        drawingModeTextEl.textContent = 'Drawing Polygon... Click canvas vertices, Right-Click mouse or Save to finish';
      }
    });
  }

  if (drawLineBtn) {
    drawLineBtn.addEventListener('click', () => {
      if (!checkMapLoaded()) {
        setActiveShapeType(null);
        return;
      }
      setActiveShapeType('line');
      const started = shapeCanvas.startDrawing('line');
      if (started && drawingIndicatorEl) {
        drawingIndicatorEl.classList.remove('hidden');
        drawingModeTextEl.textContent = 'Click 1st point (Start), then click 2nd point (End)';
      }
    });
  }

  // --- Toast Pop-up Message Controller -----------------------------------
  function showToastNotification({ title, message, type = 'success' }) {
    const container = document.getElementById('toast-container');
    if (!container) return;

    const toast = document.createElement('div');
    toast.className = `toast-pop-msg ${type === 'warning' ? 'toast-warning' : ''}`;

    let iconSvg = '';
    if (type === 'warning') {
      iconSvg = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>`;
    } else {
      iconSvg = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="20 6 9 17 4 12"/></svg>`;
    }

    toast.innerHTML = `
      <div class="toast-icon ${type === 'warning' ? 'toast-icon-warning' : ''}">${iconSvg}</div>
      <div class="toast-content">
        <div class="toast-title">${title}</div>
        <div class="toast-body">${message}</div>
      </div>
      <button class="toast-close-btn" aria-label="Close">&times;</button>
    `;

    container.appendChild(toast);

    requestAnimationFrame(() => {
      toast.classList.add('show');
    });

    const removeToast = () => {
      toast.classList.remove('show');
      toast.classList.add('hide');
      setTimeout(() => toast.remove(), 350);
    };

    toast.querySelector('.toast-close-btn').addEventListener('click', removeToast);
    setTimeout(removeToast, 3500);
  }

  function showSaveToast(shapeType, shapeId, isUpdate = false) {
    const typeFormatted = shapeType.charAt(0).toUpperCase() + shapeType.slice(1);
    const actionText = isUpdate ? 'Updated' : 'Saved';
    showToastNotification({
      title: `${actionText} ${typeFormatted} Shape`,
      message: `${typeFormatted} shape (ID #${shapeId}) saved successfully!`,
      type: 'success'
    });
  }

  function resolveTargetId(isEditing, editingShapeId) {
    const idInput = document.getElementById('form-id');
    const idVal = idInput ? idInput.value.trim() : '';

    if (idVal !== '') {
      const customId = Number(idVal);
      if (isNaN(customId) || customId < 0) {
        showToastNotification({
          title: 'Invalid Shape ID',
          message: 'Shape ID must be a non-negative number.',
          type: 'warning'
        });
        if (idInput) {
          idInput.focus();
          idInput.classList.add('input-error');
          setTimeout(() => idInput.classList.remove('input-error'), 2500);
        }
        return null;
      }

      const existing = store.get(customId);
      if (existing && (!isEditing || customId !== editingShapeId)) {
        showToastNotification({
          title: 'Shape ID Already Used',
          message: `ID #${customId} is already in use by another shape. Please enter a unique ID or leave blank to auto-assign a free ID.`,
          type: 'warning'
        });
        if (idInput) {
          idInput.focus();
          idInput.classList.add('input-error');
          setTimeout(() => idInput.classList.remove('input-error'), 2500);
        }
        return null;
      }
      return customId;
    }

    if (isEditing) return editingShapeId;
    return store.nextFreeId();
  }

  function resolveCost() {
    const costInput = document.getElementById('form-cost');
    const costValRaw = costInput ? costInput.value.trim() : '';
    let cost = Number(costValRaw || 254);

    if (isNaN(cost) || cost > 254 || cost < 1) {
      const originalCost = cost;
      if (isNaN(cost) || cost > 254) {
        cost = 254;
      } else if (cost < 1) {
        cost = 1;
      }
      if (costInput) {
        costInput.value = cost;
        costInput.focus();
        costInput.classList.add('input-error');
        setTimeout(() => costInput.classList.remove('input-error'), 2500);
      }
      showToastNotification({
        title: 'Cost Out of Range (1-254)',
        message: `Shape cost must be between 1 and 254. Value ${originalCost} has been set back to ${cost}.`,
        type: 'warning'
      });
    }
    return cost;
  }

  const formIdInputEl = document.getElementById('form-id');
  if (formIdInputEl) {
    formIdInputEl.addEventListener('input', () => {
      const val = formIdInputEl.value.trim();
      if (val !== '') {
        const customId = Number(val);
        const existing = store.get(customId);
        const isEditing = editingShapeId !== null;
        if (existing && (!isEditing || customId !== editingShapeId)) {
          formIdInputEl.classList.add('input-error');
          formIdInputEl.title = `ID #${customId} is already used by another shape`;
        } else {
          formIdInputEl.classList.remove('input-error');
          formIdInputEl.title = '';
        }
      } else {
        formIdInputEl.classList.remove('input-error');
        formIdInputEl.title = '';
      }
    });
  }

  const formCostInputEl = document.getElementById('form-cost');
  if (formCostInputEl) {
    const checkCostValidity = () => {
      const val = Number(formCostInputEl.value);
      if (formCostInputEl.value !== '' && (isNaN(val) || val > 254 || val < 1)) {
        formCostInputEl.classList.add('input-error');
        if (val > 254) {
          formCostInputEl.title = 'Cost cannot be greater than 254';
        } else if (val < 1) {
          formCostInputEl.title = 'Cost must be at least 1';
        }
      } else {
        formCostInputEl.classList.remove('input-error');
        formCostInputEl.title = '';
      }
    };

    formCostInputEl.addEventListener('input', checkCostValidity);

    formCostInputEl.addEventListener('blur', () => {
      const val = Number(formCostInputEl.value);
      if (val > 254) {
        formCostInputEl.value = 254;
        checkCostValidity();
        showToastNotification({
          title: 'Cost Exceeds Maximum (254)',
          message: 'Shape cost cannot be greater than 254. It has been set back to 254.',
          type: 'warning'
        });
      } else if (val < 1 && formCostInputEl.value !== '') {
        formCostInputEl.value = 1;
        checkCostValidity();
        showToastNotification({
          title: 'Cost Below Minimum (1)',
          message: 'Shape cost must be at least 1. It has been set back to 1.',
          type: 'warning'
        });
      }
    });
  }

  function completeDrawing() {
    if (!shapeCanvas.drawMode) return false;
    const { mode, points } = shapeCanvas.finishDrawing();
    if (drawingIndicatorEl) drawingIndicatorEl.classList.add('hidden');

    const isEditing = editingShapeId !== null;

    if (mode === 'circle') {
      if (points.length < 2) {
        showToastNotification({
          title: 'Circle Drawing Incomplete',
          message: 'Circle requires 2 points: click center point, then click radius edge point on the map.',
          type: 'warning'
        });
        return false;
      }
      const center = points[0];
      const edge = points[1];
      const radius = Math.hypot(edge[0] - center[0], edge[1] - center[1]);
      setActiveShapeType('circle');
      const circleData = {
        cx: Number(center[0].toFixed(2)),
        cy: Number(center[1].toFixed(2)),
        radius: Number(radius.toFixed(2))
      };
      pointsInput.value = JSON.stringify(circleData);

      const cost = resolveCost();
      const duration = document.getElementById('form-duration').value ? Number(document.getElementById('form-duration').value) : null;
      const targetId = resolveTargetId(isEditing, editingShapeId);
      if (targetId === null) return false;

      if (isEditing && editingShapeId !== targetId) {
        store.remove(editingShapeId);
      }

      store.upsert({
        type: 'circle',
        id: targetId,
        cost,
        duration,
        ...circleData
      });
      showSaveToast('circle', targetId, isEditing);
      if (isEditing) stopEditingShape();
      setSelectedShape(targetId);
      setActiveShapeType(null);
      shapeCanvas.stopDrawing();
      historyMgr.recordState();
      return true;
    } else if (mode === 'line') {
      if (points.length < 2) {
        showToastNotification({
          title: 'Line Drawing Incomplete',
          message: 'Line requires 2 points. Click 1st point (start) and 2nd point (end) on the map.',
          type: 'warning'
        });
        return false;
      }
      const roundedPoints = points.slice(0, 2).map(p => [Number(p[0].toFixed(2)), Number(p[1].toFixed(2))]);
      pointsInput.value = JSON.stringify(roundedPoints);

      const cost = resolveCost();
      const duration = document.getElementById('form-duration').value ? Number(document.getElementById('form-duration').value) : null;
      const thickness = Number(document.getElementById('form-thickness').value || 0.1);

      const targetId = resolveTargetId(isEditing, editingShapeId);
      if (targetId === null) return false;

      if (isEditing && editingShapeId !== targetId) {
        store.remove(editingShapeId);
      }

      store.upsert({
        type: 'line',
        id: targetId,
        cost,
        duration,
        points: roundedPoints,
        thickness
      });
      showSaveToast('line', targetId, isEditing);
      if (isEditing) stopEditingShape();
      setSelectedShape(targetId);
      setActiveShapeType(null);
      shapeCanvas.stopDrawing();
      historyMgr.recordState();
      return true;
    } else if (mode === 'polygon') {
      let finalPoints = points;
      const geomVal = pointsInput ? pointsInput.value.trim() : '';
      if ((!finalPoints || finalPoints.length < 3) && geomVal) {
        try {
          const parsed = JSON.parse(geomVal);
          if (Array.isArray(parsed) && parsed.length >= 3) {
            finalPoints = parsed;
          }
        } catch (e) {}
      }

      if (!finalPoints || finalPoints.length < 3) {
        showToastNotification({
          title: 'Polygon Requires 3 Points',
          message: 'Please click at least 3 points on the map canvas to draw a polygon before saving.',
          type: 'warning'
        });
        return false;
      }

      const roundedPoints = finalPoints.map(p => [Number(Number(p[0]).toFixed(2)), Number(Number(p[1]).toFixed(2))]);
      pointsInput.value = JSON.stringify(roundedPoints);

      const cost = resolveCost();
      const duration = document.getElementById('form-duration').value ? Number(document.getElementById('form-duration').value) : null;
      const filledEl = document.getElementById('form-filled');
      const filled = filledEl ? filledEl.checked : true;

      const targetId = resolveTargetId(isEditing, editingShapeId);
      if (targetId === null) return false;

      if (isEditing && editingShapeId !== targetId) {
        store.remove(editingShapeId);
      }

      store.upsert({
        type: 'polygon',
        id: targetId,
        cost,
        duration,
        points: roundedPoints,
        filled
      });

      showSaveToast('polygon', targetId, isEditing);
      if (isEditing) stopEditingShape();
      setSelectedShape(targetId);
      setActiveShapeType(null);
      shapeCanvas.stopDrawing();
      historyMgr.recordState();
      return true;
    }
    return false;
  }

  const finishDrawBtn = document.getElementById('finish-draw-btn');
  if (finishDrawBtn) finishDrawBtn.addEventListener('click', completeDrawing);
  canvasEl.addEventListener('shape:circle-completed', completeDrawing);
  canvasEl.addEventListener('shape:line-completed', completeDrawing);
  canvasEl.addEventListener('shape:finish-requested', completeDrawing);

  function cancelCurrentDrawing() {
    shapeCanvas.cancelDrawing();
    setActiveShapeType(null);
    if (drawingIndicatorEl) drawingIndicatorEl.classList.add('hidden');
  }

  const cancelDrawBtn = document.getElementById('cancel-draw-btn');
  if (cancelDrawBtn) {
    cancelDrawBtn.addEventListener('click', cancelCurrentDrawing);
  }

  // --- Keyboard Shortcut: Esc Key to Cancel Drawing -----------------------
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (shapeCanvas.drawMode) {
        cancelCurrentDrawing();
        showToastNotification({
          title: 'Drawing Cancelled',
          message: 'Drawing mode was cancelled.',
          type: 'info'
        });
      }
    }
  });

  // --- Clear all shapes ---------------------------------------------------
  const clearAllBtn = document.getElementById('clear-all-btn');
  if (clearAllBtn) {
    clearAllBtn.addEventListener('click', () => {
      if (!confirm('Are you sure you want to clear all shapes from workspace?')) return;
      store.clear();
      setSelectedShape(null);
      stopEditingShape();
      historyMgr.recordState();
    });
  }

  // --- Shape Form Submission (Save / Update Shape Button) ------------------
  document.getElementById('shape-form').addEventListener('submit', (e) => {
    e.preventDefault();

    const f = e.target;
    const isEditing = editingShapeId !== null;
    const editingShape = isEditing ? store.get(editingShapeId) : null;
    const geomVal = f.querySelector('#form-points').value.trim();

    let type = activeShapeType || (editingShape ? editingShape.type : null);

    // Auto-detect shape type from geometry input if no tool is active
    if (!type && geomVal) {
      if (geomVal.includes('radius') || geomVal.includes('cx')) {
        type = 'circle';
      } else {
        try {
          const parsed = JSON.parse(geomVal);
          if (Array.isArray(parsed)) {
            if (parsed.length === 2) type = 'line';
            else if (parsed.length >= 3) type = 'polygon';
          }
        } catch (err) {}
      }
    }

    // 1. If currently in canvas drawing mode:
    if (shapeCanvas.drawMode && !isEditing) {
      if (shapeCanvas.draftPoints.length === 0 && !geomVal) {
        showToastNotification({
          title: 'No Shape Drawn',
          message: 'Please click on the map canvas to draw your shape before clicking Save.',
          type: 'warning'
        });
        return;
      }
      if (shapeCanvas.draftPoints.length > 0) {
        const saved = completeDrawing();
        if (saved) {
          stopEditingShape();
        }
        return;
      }
    }

    if (!type) {
      showToastNotification({
        title: 'No Shape Tool Selected',
        message: 'Please select a shape tool (Circle, Polygon, or Line) and click on the map canvas first.',
        type: 'warning'
      });
      return;
    }

    const targetId = resolveTargetId(isEditing, editingShapeId);
    if (targetId === null) return;

    const raw = {
      type,
      id: targetId,
      cost: resolveCost(),
      duration: f.querySelector('#form-duration').value ? Number(f.querySelector('#form-duration').value) : null,
    };

    if (type === 'circle') {
      let parsed = null;
      if (geomVal) {
        try {
          if (geomVal.startsWith('{')) {
            const p = JSON.parse(geomVal);
            if (p.cx != null && p.cy != null && p.radius != null && !isNaN(p.cx) && !isNaN(p.cy) && !isNaN(p.radius) && Number(p.radius) > 0) {
              parsed = { cx: Number(p.cx), cy: Number(p.cy), radius: Number(p.radius) };
            }
          } else if (geomVal.startsWith('[')) {
            const p = JSON.parse(geomVal);
            if (Array.isArray(p) && p.length >= 3 && !isNaN(p[0]) && !isNaN(p[1]) && !isNaN(p[2]) && Number(p[2]) > 0) {
              parsed = { cx: Number(p[0]), cy: Number(p[1]), radius: Number(p[2]) };
            }
          } else {
            const parts = geomVal.split(/\s+/).map(Number).filter(n => !isNaN(n));
            if (parts.length >= 3 && parts[2] > 0) {
              parsed = { cx: parts[0], cy: parts[1], radius: parts[2] };
            }
          }
        } catch (err) {}
      }

      const cx = parsed ? parsed.cx : (editingShape ? editingShape.cx : undefined);
      const cy = parsed ? parsed.cy : (editingShape ? editingShape.cy : undefined);
      const radius = parsed ? parsed.radius : (editingShape ? editingShape.radius : undefined);

      if (cx === undefined || cy === undefined || radius === undefined || isNaN(cx) || isNaN(cy) || isNaN(radius) || radius <= 0) {
        showToastNotification({
          title: 'No Circle Drawn',
          message: 'Please click on the map canvas to draw a circle before clicking Save.',
          type: 'warning'
        });
        return;
      }

      raw.cx = cx;
      raw.cy = cy;
      raw.radius = radius;
    } else {
      let pts = editingShape ? editingShape.points : undefined;
      if (geomVal) {
        try {
          const parsedPts = JSON.parse(geomVal);
          if (Array.isArray(parsedPts) && parsedPts.length > 0) {
            pts = parsedPts;
          }
        } catch (err) {}
      }

      if (!pts || !Array.isArray(pts) || pts.length === 0) {
        showToastNotification({
          title: `Invalid ${type.charAt(0).toUpperCase() + type.slice(1)} Geometry`,
          message: `Please draw your ${type} on the map canvas or enter valid points JSON like [[x1,y1],[x2,y2]].`,
          type: 'warning'
        });
        return;
      }

      raw.points = pts;

      if (type === 'line') {
        if (raw.points.length < 2) {
          showToastNotification({
            title: 'Line Requires 2 Points',
            message: 'Please click 2 points on the map canvas to draw a line segment before saving.',
            type: 'warning'
          });
          return;
        }
        raw.thickness = Number(f.querySelector('#form-thickness').value || 0.1);
      } else if (type === 'polygon') {
        if (raw.points.length < 3) {
          showToastNotification({
            title: 'Polygon Requires 3 Points',
            message: 'Please click at least 3 points on the map canvas to draw a polygon before saving.',
            type: 'warning'
          });
          return;
        }
        raw.filled = f.querySelector('#form-filled').checked;
      }
    }

    try {
      if (isEditing && editingShapeId !== targetId) {
        store.remove(editingShapeId);
      }
      store.upsert(raw);
      showSaveToast(type, targetId, isEditing);
      historyMgr.recordState();
      stopEditingShape();
      setSelectedShape(targetId);
      setActiveShapeType(null);
      shapeCanvas.stopDrawing();
      if (drawingIndicatorEl) drawingIndicatorEl.classList.add('hidden');
    } catch (err) {
      showToastNotification({
        title: 'Save Failed',
        message: err.message || 'Failed to save shape.',
        type: 'warning'
      });
    }
  });

  // --- Shape Table Rendering & Search ------------------------------------
  const tbody = document.querySelector('#shapes-table tbody');
  const shapesSearchInput = document.getElementById('shapes-search-input');
  let searchQuery = '';

  if (shapesSearchInput) {
    shapesSearchInput.addEventListener('input', () => {
      searchQuery = shapesSearchInput.value.trim().toLowerCase();
      renderTable(store.all());
    });
  }

  store.onChange(renderTable);

  function renderTable(shapes) {
    if (shapesCountEl) shapesCountEl.textContent = shapes.length;
    tbody.innerHTML = '';

    let filtered = shapes;
    if (searchQuery) {
      filtered = shapes.filter(s => {
        const idStr = String(s.id).toLowerCase();
        const typeStr = String(s.type).toLowerCase();
        return idStr.includes(searchQuery) || typeStr.includes(searchQuery);
      });
    }
    
    if (filtered.length === 0) {
      const tr = document.createElement('tr');
      const msg = shapes.length === 0 ? 'No shapes added yet' : `No shapes matching "${searchQuery}"`;
      tr.innerHTML = `<td colspan="5" style="text-align: center; color: var(--text-muted); padding: 1.5rem;">${msg}</td>`;
      tbody.appendChild(tr);
      return;
    }

    for (const s of filtered) {
      const tr = document.createElement('tr');
      if (s.id === selectedShapeId) {
        tr.classList.add('selected-row');
      }

      const expiredTag = isExpired(s) ? ' <span class="tag tag-expired">expired</span>' : '';
      tr.innerHTML = `
        <td class="font-mono">#${s.id}</td>
        <td><span class="shape-type-badge">${s.type}</span></td>
        <td class="font-mono">${s.cost}</td>
        <td class="font-mono">${s.duration ? s.duration + 's' : '∞'}${expiredTag}</td>
        <td class="text-right">
          <div class="action-btn-group">
            <button data-id="${s.id}" class="btn btn-secondary btn-icon-only edit-btn" title="Edit Shape">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
            </button>
            <button data-id="${s.id}" class="btn btn-danger-outline btn-icon-only del-btn" title="Delete Shape">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2"/></svg>
            </button>
          </div>
        </td>
      `;

      // Select / Isolate shape on row click
      tr.addEventListener('click', (e) => {
        if (e.target.closest('.del-btn') || e.target.closest('.edit-btn')) return;
        setSelectedShape(s.id);
      });

      tbody.appendChild(tr);
    }

    // Attach Edit button listeners
    tbody.querySelectorAll('.edit-btn').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const id = Number(btn.dataset.id);
        const targetShape = store.get(id);
        if (targetShape) {
          openShapeModal(targetShape);
        }
      });
    });

    // Attach Delete button listeners
    tbody.querySelectorAll('.del-btn').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const id = Number(btn.dataset.id);
        const targetShape = store.get(id);
        if (targetShape) {
          openDeleteModal(targetShape);
        }
      });
    });
  }

  setInterval(() => renderTable(store.all()), 1000);
}
