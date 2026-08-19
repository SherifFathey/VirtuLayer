/**
 * Author: Sherif Fathey
 * File: js/shapeModel.js
 * Description: Pure data model and reactive ShapeStore repository. Enforces shape validation rules for Circles, Lines, and Polygons, manages shape state in memory, and provides subscriber notification listeners for state updates.
 */

const SHAPE_TYPES = Object.freeze({
  CIRCLE: 'circle',
  LINE: 'line',
  POLYGON: 'polygon',
});

const ID_MIN = 0;
const ID_MAX = Number.MAX_SAFE_INTEGER;
const COST_MIN = 1;
const COST_MAX = 254;

class ValidationError extends Error {}

function assertRange(value, min, max, label) {
  if (typeof value !== 'number' || Number.isNaN(value) || value < min || value > max) {
    throw new ValidationError(`${label} must be a number in [${min}, ${max}], got ${value}`);
  }
}

function assertNonNegativeInt(value, label) {
  if (typeof value !== 'number' || Number.isNaN(value) || value < 0) {
    throw new ValidationError(`${label} must be a non-negative number, got ${value}`);
  }
}

function baseFields({ id, cost, expiresAt = null, duration = null }) {
  assertNonNegativeInt(id, 'id');
  assertRange(cost, COST_MIN, COST_MAX, 'cost');
  if (expiresAt !== null && duration !== null) {
    throw new ValidationError('Provide either expiresAt or duration, not both');
  }
  return { id, cost, expiresAt, duration };
}

function makeCircle({ id, cost, cx, cy, radius, ...rest }) {
  if (typeof cx !== 'number' || typeof cy !== 'number') {
    throw new ValidationError('circle requires numeric cx, cy');
  }
  if (typeof radius !== 'number' || radius <= 0) {
    throw new ValidationError('circle requires radius > 0');
  }
  return { type: SHAPE_TYPES.CIRCLE, ...baseFields({ id, cost, ...rest }), cx, cy, radius };
}

function makeLine({ id, cost, points, thickness = 0.1, ...rest }) {
  if (!Array.isArray(points) || points.length < 2) {
    throw new ValidationError('line requires at least 2 points');
  }
  return { type: SHAPE_TYPES.LINE, ...baseFields({ id, cost, ...rest }), points, thickness: Number(thickness) || 0.1 };
}

function makePolygon({ id, cost, points, filled = true, ...rest }) {
  if (!Array.isArray(points) || points.length < 3) {
    throw new ValidationError('polygon requires at least 3 points');
  }
  return { type: SHAPE_TYPES.POLYGON, ...baseFields({ id, cost, ...rest }), points, filled: !!filled };
}

function makeShape(raw) {
  switch (raw.type) {
    case SHAPE_TYPES.CIRCLE: return makeCircle(raw);
    case SHAPE_TYPES.LINE: return makeLine(raw);
    case SHAPE_TYPES.POLYGON: return makePolygon(raw);
    default: throw new ValidationError(`Unknown shape type: ${raw.type}`);
  }
}

function isExpired(shape, now = Date.now(), createdAt = null) {
  if (shape.expiresAt != null) return now >= shape.expiresAt;
  if (shape.duration != null && createdAt != null) return now >= createdAt + shape.duration * 1000;
  return false;
}

class ShapeStore {
  constructor() {
    this._shapes = new Map();
    this._listeners = new Set();
  }

  all() { return [...this._shapes.values()]; }

  get(id) { return this._shapes.get(id); }

  upsert(shape) {
    const validated = makeShape(shape);
    this._shapes.set(validated.id, validated);
    this._notify();
    return validated;
  }

  remove(id) {
    const existed = this._shapes.delete(id);
    if (existed) this._notify();
    return existed;
  }

  clear() {
    this._shapes.clear();
    this._notify();
  }

  nextFreeId() {
    let i = 1;
    while (this._shapes.has(i)) i++;
    return i;
  }

  onChange(fn) { this._listeners.add(fn); return () => this._listeners.delete(fn); }
  _notify() { for (const fn of this._listeners) fn(this.all()); }
}
