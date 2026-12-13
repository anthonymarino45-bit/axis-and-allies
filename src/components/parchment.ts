/**
 * Helpers for the "Parchment" map style: an antique, hand-drawn world map.
 *
 * - `inkPoints` turns a territory outline into a slightly wobbly, hand-inked
 *   line. The wobble depends only on position, so two territories sharing a
 *   border wobble identically and no gaps open between them.
 * - `paperTexture` / `grainTile` paint aged paper once on a canvas, so the map
 *   needs no live SVG filters (panning and zooming stay fast).
 */

// ---------------------------------------------------------------------------
// Smooth position-based noise
// ---------------------------------------------------------------------------

function hash(ix: number, iy: number, seed: number): number {
  let h = (ix * 374761393 + iy * 668265263 + seed * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return ((h >>> 0) / 4294967295) * 2 - 1;
}

/** Value noise in [-1, 1], smooth between lattice points. */
function noise(x: number, y: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const a = hash(ix, iy, seed);
  const b = hash(ix + 1, iy, seed);
  const c = hash(ix, iy + 1, seed);
  const d = hash(ix + 1, iy + 1, seed);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

/** How far a point is nudged: a slow sway plus a faint tremor of the pen. */
function nudge(x: number, y: number, amp: number): [number, number] {
  const sway = 1 / 75;
  const tremor = 1 / 16;
  const dx = noise(x * sway, y * sway, 1) + 0.3 * noise(x * tremor, y * tremor, 3);
  const dy = noise(x * sway, y * sway, 2) + 0.3 * noise(x * tremor, y * tremor, 4);
  return [x + dx * amp, y + dy * amp];
}

const inkCache = new Map<string, string>();

/**
 * A hand-inked version of an SVG `points` string: edges are split into short
 * strokes and every point is nudged by position-based noise.
 */
export function inkPoints(points: string, amp = 6, step = 14): string {
  const key = `${amp}:${step}:${points}`;
  const cached = inkCache.get(key);
  if (cached) return cached;
  const pts = points
    .trim()
    .split(/\s+/)
    .map((p) => p.split(",").map(Number) as [number, number]);
  const out: string[] = [];
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[(i + 1) % pts.length];
    const len = Math.hypot(x2 - x1, y2 - y1);
    // The same edge seen from the other side splits at the same places.
    const n = Math.max(1, Math.round(len / step));
    for (let k = 0; k < n; k++) {
      const t = k / n;
      const [nx, ny] = nudge(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t, amp);
      out.push(`${nx.toFixed(1)},${ny.toFixed(1)}`);
    }
  }
  const result = out.join(" ");
  inkCache.set(key, result);
  return result;
}

// ---------------------------------------------------------------------------
// Paper
// ---------------------------------------------------------------------------

function rng(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let paperUrl: string | null = null;

/** The whole sheet: mottled cream paper, fibres, a few stains, burnt edges. */
export function paperTexture(): string {
  if (paperUrl) return paperUrl;
  const W = 1400;
  const H = 764;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d");
  if (!g) return "";
  const rand = rng(20251945);
  g.fillStyle = "#ead9b4";
  g.fillRect(0, 0, W, H);
  // Mottling: broad soft blotches of darker and lighter tone.
  for (let i = 0; i < 260; i++) {
    const x = rand() * W;
    const y = rand() * H;
    const r = 20 + rand() * 140;
    const dark = rand() < 0.6;
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, dark ? `rgba(150,105,45,${0.05 + rand() * 0.07})` : `rgba(255,248,225,${0.06 + rand() * 0.08})`);
    grad.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = grad;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // Fibres.
  g.lineWidth = 0.6;
  for (let i = 0; i < 900; i++) {
    const x = rand() * W;
    const y = rand() * H;
    const a = rand() * Math.PI;
    const l = 3 + rand() * 12;
    g.strokeStyle = `rgba(110,75,30,${0.05 + rand() * 0.08})`;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
    g.stroke();
  }
  // A few old stains with darker rims.
  for (let i = 0; i < 5; i++) {
    const x = 80 + rand() * (W - 160);
    const y = 60 + rand() * (H - 120);
    const r = 25 + rand() * 55;
    const ring = g.createRadialGradient(x, y, r * 0.75, x, y, r);
    ring.addColorStop(0, "rgba(140,90,30,0.02)");
    ring.addColorStop(0.85, "rgba(120,75,25,0.13)");
    ring.addColorStop(1, "rgba(120,75,25,0)");
    g.fillStyle = ring;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }
  // Burnt, darkened edges.
  const v = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.62);
  v.addColorStop(0, "rgba(90,55,20,0)");
  v.addColorStop(0.8, "rgba(90,55,20,0.22)");
  v.addColorStop(1, "rgba(60,35,10,0.55)");
  g.fillStyle = v;
  g.fillRect(0, 0, W, H);
  paperUrl = c.toDataURL("image/jpeg", 0.88);
  return paperUrl;
}

let grainUrl: string | null = null;

/** A small tile of paper grain, laid over the land so the wash looks painted. */
export function grainTile(): string {
  if (grainUrl) return grainUrl;
  const S = 160;
  const c = document.createElement("canvas");
  c.width = S;
  c.height = S;
  const g = c.getContext("2d");
  if (!g) return "";
  const img = g.createImageData(S, S);
  const rand = rng(1939);
  for (let i = 0; i < S * S; i++) {
    const v = 200 + rand() * 55;
    img.data[i * 4] = v;
    img.data[i * 4 + 1] = v * 0.96;
    img.data[i * 4 + 2] = v * 0.88;
    img.data[i * 4 + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  grainUrl = c.toDataURL("image/png");
  return grainUrl;
}

// ---------------------------------------------------------------------------
// Ornaments
// ---------------------------------------------------------------------------

/** A sixteen-point compass rose, as SVG path data centred on (0, 0). */
export function compassRosePaths(r: number): { dark: string; light: string } {
  let dark = "";
  let light = "";
  for (let i = 0; i < 16; i++) {
    const a = (Math.PI * 2 * i) / 16 - Math.PI / 2;
    const len = i % 4 === 0 ? r : i % 2 === 0 ? r * 0.68 : r * 0.45;
    const w = i % 4 === 0 ? r * 0.13 : r * 0.08;
    const tip = [Math.cos(a) * len, Math.sin(a) * len];
    const left = [Math.cos(a - Math.PI / 2) * w, Math.sin(a - Math.PI / 2) * w];
    const right = [Math.cos(a + Math.PI / 2) * w, Math.sin(a + Math.PI / 2) * w];
    // Each point has a shaded and an unshaded half, like an engraved rose.
    dark += `M0,0 L${left[0].toFixed(1)},${left[1].toFixed(1)} L${tip[0].toFixed(1)},${tip[1].toFixed(1)} Z `;
    light += `M0,0 L${right[0].toFixed(1)},${right[1].toFixed(1)} L${tip[0].toFixed(1)},${tip[1].toFixed(1)} Z `;
  }
  return { dark, light };
}

// ---------------------------------------------------------------------------
// Hand-drawn sea zones
// ---------------------------------------------------------------------------

const seaCache = new Map<string, string>();

// Distance to the nearest land, on a coarse grid, so sea zones can keep their
// exact shape along coastlines (where it decides which coast a zone touches)
// and only turn freely hand-drawn out in open water.
const CELL = 10;
let coastSig = "";
let coastGrid: { x0: number; y0: number; w: number; h: number; dist: Float32Array } | null = null;

/** Prepare the coast guide from the land territories' true outlines. */
export function setCoastGuide(lands: Array<{ points: string }>): void {
  const sig = `${lands.length}:${lands.reduce((n, l) => n + l.points.length, 0)}`;
  if (sig === coastSig) return;
  const polys = lands.map((l) =>
    l.points.trim().split(/\s+/).map((p) => p.split(",").map(Number) as [number, number]),
  );
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const poly of polys) for (const [x, y] of poly) {
    if (x < minX) minX = x; if (y < minY) minY = y; if (x > maxX) maxX = x; if (y > maxY) maxY = y;
  }
  const x0 = minX - 400, y0 = minY - 400;
  const w = Math.ceil((maxX - minX + 800) / CELL), h = Math.ceil((maxY - minY + 800) / CELL);
  const dist = new Float32Array(w * h).fill(1e9);
  // Rasterize land with scanlines (cell centres), marking distance 0.
  for (const poly of polys) {
    let pMinY = Infinity, pMaxY = -Infinity;
    for (const [, y] of poly) { if (y < pMinY) pMinY = y; if (y > pMaxY) pMaxY = y; }
    for (let row = Math.floor((pMinY - y0) / CELL); row <= Math.ceil((pMaxY - y0) / CELL); row++) {
      if (row < 0 || row >= h) continue;
      const cy = y0 + (row + 0.5) * CELL;
      const xs: number[] = [];
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const [xi, yi] = poly[i], [xj, yj] = poly[j];
        if ((yi > cy) !== (yj > cy)) xs.push(xi + ((cy - yi) * (xj - xi)) / (yj - yi));
      }
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const c0 = Math.max(0, Math.ceil((xs[k] - x0) / CELL - 0.5));
        const c1 = Math.min(w - 1, Math.floor((xs[k + 1] - x0) / CELL - 0.5));
        for (let c = c0; c <= c1; c++) dist[row * w + c] = 0;
      }
    }
  }
  // Two-pass chamfer distance transform (in map units).
  const D = CELL, DD = CELL * Math.SQRT2;
  for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) {
    const i = r * w + c;
    let v = dist[i];
    if (c > 0) v = Math.min(v, dist[i - 1] + D);
    if (r > 0) {
      v = Math.min(v, dist[i - w] + D);
      if (c > 0) v = Math.min(v, dist[i - w - 1] + DD);
      if (c < w - 1) v = Math.min(v, dist[i - w + 1] + DD);
    }
    dist[i] = v;
  }
  for (let r = h - 1; r >= 0; r--) for (let c = w - 1; c >= 0; c--) {
    const i = r * w + c;
    let v = dist[i];
    if (c < w - 1) v = Math.min(v, dist[i + 1] + D);
    if (r < h - 1) {
      v = Math.min(v, dist[i + w] + D);
      if (c < w - 1) v = Math.min(v, dist[i + w + 1] + DD);
      if (c > 0) v = Math.min(v, dist[i + w - 1] + DD);
    }
    dist[i] = v;
  }
  coastGrid = { x0, y0, w, h, dist };
  coastSig = sig;
  seaCache.clear();
}

function distanceToLand(x: number, y: number): number {
  if (!coastGrid) return 1e9;
  const c = Math.floor((x - coastGrid.x0) / CELL), r = Math.floor((y - coastGrid.y0) / CELL);
  if (c < 0 || r < 0 || c >= coastGrid.w || r >= coastGrid.h) return 1e9;
  return coastGrid.dist[r * coastGrid.w + c];
}

/**
 * Redraw a hexagonal sea zone as an irregular, hand-drawn region. Every
 * corner is pushed by smooth noise that depends only on where the corner is,
 * so neighbouring zones move their shared corners identically: the honeycomb
 * becomes an organic patchwork of sea regions with no gaps, and every zone
 * keeps exactly the same neighbours.
 */
export function seaZonePoints(points: string): string {
  const cached = seaCache.get(points);
  if (cached) return cached;
  const pts = points
    .trim()
    .split(/\s+/)
    .map((p) => p.split(",").map(Number) as [number, number]);
  const corners = pts.map(([x, y]) => {
    // Snap so the same corner computed from two neighbouring hexes matches exactly.
    const sx = Math.round(x / 2) * 2;
    const sy = Math.round(y / 2) * 2;
    const f = 1 / 150;
    const dx = noise(sx * f, sy * f, 11) * 0.75 + noise(sx * f * 2.3, sy * f * 2.3, 13) * 0.25;
    const dy = noise(sx * f, sy * f, 12) * 0.75 + noise(sx * f * 2.3, sy * f * 2.3, 14) * 0.25;
    // Near a coast the corner stays put, so the zone shows the true coastline it touches.
    const room = Math.max(0, Math.min(1, (distanceToLand(sx, sy) - 30) / 140));
    return `${(sx + dx * 44 * room).toFixed(1)},${(sy + dy * 44 * room).toFixed(1)}`;
  });
  // Then ink the edges with a gentle, meandering hand.
  const result = inkPoints(corners.join(" "), 6, 16);
  seaCache.set(points, result);
  return result;
}

// ---------------------------------------------------------------------------
// Hand-drawn land: smooth, organic borders with no blocky edges
// ---------------------------------------------------------------------------

type Pt = [number, number];

/** Evenly spaced points along a polyline (keeps both ends exactly). */
function resample(line: Pt[], spacing: number): Pt[] {
  const out: Pt[] = [line[0]];
  let carry = 0;
  for (let i = 1; i < line.length; i++) {
    const [x1, y1] = line[i - 1];
    const [x2, y2] = line[i];
    const seg = Math.hypot(x2 - x1, y2 - y1);
    let d = spacing - carry;
    while (d < seg) {
      out.push([x1 + ((x2 - x1) * d) / seg, y1 + ((y2 - y1) * d) / seg]);
      d += spacing;
    }
    carry = seg - (d - spacing);
  }
  const last = line[line.length - 1];
  const prev = out[out.length - 1];
  if (Math.hypot(last[0] - prev[0], last[1] - prev[1]) < spacing * 0.4) out.pop();
  out.push(last);
  return out;
}

/** Moving-average smoothing that keeps the end points where they are. */
function smoothOpen(line: Pt[], passes: number): Pt[] {
  let cur = line;
  for (let p = 0; p < passes; p++) {
    const next: Pt[] = [cur[0]];
    for (let i = 1; i < cur.length - 1; i++) {
      next.push([
        (cur[i - 1][0] + 2 * cur[i][0] + cur[i + 1][0]) / 4,
        (cur[i - 1][1] + 2 * cur[i][1] + cur[i + 1][1]) / 4,
      ]);
    }
    if (cur.length > 1) next.push(cur[cur.length - 1]);
    cur = next;
  }
  return cur;
}

function smoothClosed(ring: Pt[], passes: number): Pt[] {
  let cur = ring;
  for (let p = 0; p < passes; p++) {
    const n = cur.length;
    cur = cur.map((pt, i) => {
      const a = cur[(i - 1 + n) % n];
      const b = cur[(i + 1) % n];
      return [(a[0] + 2 * pt[0] + b[0]) / 4, (a[1] + 2 * pt[1] + b[1]) / 4] as Pt;
    });
  }
  return cur;
}

const LAND_SPACING = 9;
const LAND_WOBBLE = 11;

/** A slow meander for long straight borders, on top of the pen's own sway. */
function meander(x: number, y: number): Pt {
  const f = 1 / 130;
  const [nx, ny] = nudge(x, y, LAND_WOBBLE);
  return [nx + noise(x * f, y * f, 21) * 7, ny + noise(x * f, y * f, 22) * 7];
}

function length(line: Pt[]): number {
  let n = 0;
  for (let i = 1; i < line.length; i++) n += Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]);
  return n;
}

/** Smooth, then ink: one stretch of border, processed once for both sides. */
function inkArc(line: Pt[]): Pt[] {
  const smooth = smoothOpen(resample(line, LAND_SPACING), length(line) < 120 ? 1 : 3);
  return smooth.map(([x, y]) => meander(x, y));
}

let landSig = "";
let landResult = new Map<string, string>();

/**
 * Hand-drawn outlines for every land territory. Borders are split at the
 * points where three territories (or a border and the coast) meet; each
 * shared stretch is smoothed and inked once and used by both neighbours,
 * so territories still fit together exactly.
 */
export function handDrawnLand(lands: Array<{ id: string; points: string }>): Map<string, string> {
  const sig = `${lands.length}:${lands.reduce((n, l) => n + l.points.length, 0)}`;
  if (sig === landSig) return landResult;

  const key = (p: Pt) => `${p[0]},${p[1]}`;
  const rings = lands.map((l) => {
    const pts = l.points
      .trim()
      .split(/\s+/)
      .map((s) => s.split(",").map(Number) as Pt);
    // Drop repeated consecutive points.
    return pts.filter((p, i) => i === 0 || key(p) !== key(pts[i - 1]));
  });

  // How many distinct border segments meet at each corner.
  const edges = new Set<string>();
  const degree = new Map<string, Set<string>>();
  for (const ring of rings) {
    for (let i = 0; i < ring.length; i++) {
      const a = key(ring[i]);
      const b = key(ring[(i + 1) % ring.length]);
      if (a === b) continue;
      const e = a < b ? `${a}|${b}` : `${b}|${a}`;
      if (edges.has(e)) continue;
      edges.add(e);
      (degree.get(a) ?? degree.set(a, new Set()).get(a)!).add(b);
      (degree.get(b) ?? degree.set(b, new Set()).get(b)!).add(a);
    }
  }
  const isNode = (p: Pt) => (degree.get(key(p))?.size ?? 2) !== 2;

  const arcCache = new Map<string, Pt[]>();
  const result = new Map<string, string>();
  lands.forEach((land, li) => {
    const ring = rings[li];
    if (ring.length < 3) {
      result.set(land.id, land.points);
      return;
    }
    const nodeIdx = ring.map((p, i) => (isNode(p) ? i : -1)).filter((i) => i >= 0);
    let out: Pt[];
    if (nodeIdx.length === 0) {
      // An island or a territory with one unbroken border.
      const closed = [...ring, ring[0]];
      const perimeter = length(closed);
      // Small islands get a lighter touch so they keep their size.
      const res = resample(closed, perimeter < 260 ? 5 : LAND_SPACING);
      res.pop();
      const wobble = perimeter < 260 ? 3 : LAND_WOBBLE;
      out = smoothClosed(res, perimeter < 260 ? 1 : 3).map(([x, y]) => nudge(x, y, wobble));
    } else {
      out = [];
      const n = ring.length;
      for (let k = 0; k < nodeIdx.length; k++) {
        const from = nodeIdx[k];
        const to = nodeIdx[(k + 1) % nodeIdx.length];
        const arc: Pt[] = [];
        for (let i = from; ; i = (i + 1) % n) {
          arc.push(ring[i]);
          if (i === to && arc.length > 1) break;
          if (arc.length > n + 1) break;
        }
        const fwd = arc.map(key).join(";");
        const rev = [...arc].reverse().map(key).join(";");
        const canonical = fwd < rev ? fwd : rev;
        let inked = arcCache.get(canonical);
        if (!inked) {
          inked = inkArc(fwd < rev ? arc : [...arc].reverse());
          arcCache.set(canonical, inked);
        }
        const oriented = fwd < rev ? inked : [...inked].reverse();
        out.push(...oriented.slice(0, -1)); // the next arc starts at this end
      }
    }
    result.set(land.id, out.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" "));
  });

  landSig = sig;
  landResult = result;
  return result;
}
