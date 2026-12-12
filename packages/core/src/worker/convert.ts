/**
 * Conversión streaming IFC -> chunks compactos.
 * Independiente del entorno: recibe la API de web-ifc ya inicializada, así se
 * puede probar en Node y ejecutar en un Worker de navegador.
 */
import type { ChunkData, LoadStats } from '../protocol';

/** Subconjunto de web-ifc que usamos (permite probar con mocks). */
export interface IfcApiLike {
  GetAllTypesOfModel(modelID: number): { typeID: number; typeName: string }[];
  IsIfcElement(type: number): boolean;
  GetLineIDsWithType(modelID: number, type: number, includeInherited?: boolean): { size(): number; get(i: number): number };
  GetFlatMesh(modelID: number, expressID: number): {
    geometries: { size(): number; get(i: number): PlacedGeometryLike };
    delete(): void;
  };
  GetGeometry(modelID: number, geometryExpressID: number): {
    GetVertexData(): number;
    GetVertexDataSize(): number;
    GetIndexData(): number;
    GetIndexDataSize(): number;
    delete(): void;
  };
  GetVertexArray(ptr: number, size: number): Float32Array;
  GetIndexArray(ptr: number, size: number): Uint32Array;
}

export interface PlacedGeometryLike {
  color: { x: number; y: number; z: number; w: number };
  hasColor?: boolean;
  geomType?: number;
  geometryExpressID: number;
  flatTransformation: ArrayLike<number>;
}

export interface ConvertOptions {
  chunkVertices: number;
  maxTriangles: number;
}

export type EmitChunk = (chunk: ChunkData) => void;
export type EmitProgress = (ratio: number, triangles: number) => void;

const SKIP = /^IFC(OPENINGELEMENT|VIRTUALELEMENT|ANNOTATION|GRID|SPACE)/;
const TIER0 = /^IFC(WALL|SLAB|COLUMN|BEAM|ROOF|FOOTING|PILE|STAIR|RAMP|CURTAINWALL|PLATE|MEMBER|COVERING)/;
const TIER1 = /^IFC(WINDOW|DOOR|RAILING|BUILDINGELEMENTPROXY)/;

/** Estructura primero, aberturas/acabados después, resto (mobiliario, MEP) al final. */
export function tierOf(typeName: string): 0 | 1 | 2 {
  const n = typeName.toUpperCase();
  if (TIER0.test(n)) return 0;
  if (TIER1.test(n)) return 1;
  return 2;
}

interface Piece {
  pos: Float32Array;
  nrm: Int8Array;
  col: Uint8Array;
  ind: Uint32Array;
  expressID: number;
}

class Batch {
  pieces: Piece[] = [];
  verts = 0;
  indices = 0;
  constructor(readonly transparent: boolean) {}
}

function flush(batch: Batch, emit: EmitChunk): number {
  if (batch.verts === 0) return 0;
  const positions = new Float32Array(batch.verts * 3);
  const normals = new Int8Array(batch.verts * 3);
  const colors = new Uint8Array(batch.verts * 4);
  const indices = new Uint32Array(batch.indices);
  const ranges = new Uint32Array(batch.pieces.length * 3);
  const bbox = new Float32Array([Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]);

  let v = 0;
  let i = 0;
  let r = 0;
  for (const p of batch.pieces) {
    positions.set(p.pos, v * 3);
    normals.set(p.nrm, v * 3);
    colors.set(p.col, v * 4);
    for (let k = 0; k < p.ind.length; k++) indices[i + k] = p.ind[k]! + v;
    ranges[r++] = p.expressID;
    ranges[r++] = i;
    ranges[r++] = p.ind.length;
    for (let k = 0; k < p.pos.length; k += 3) {
      const x = p.pos[k]!, y = p.pos[k + 1]!, z = p.pos[k + 2]!;
      if (x < bbox[0]!) bbox[0] = x;
      if (y < bbox[1]!) bbox[1] = y;
      if (z < bbox[2]!) bbox[2] = z;
      if (x > bbox[3]!) bbox[3] = x;
      if (y > bbox[4]!) bbox[4] = y;
      if (z > bbox[5]!) bbox[5] = z;
    }
    v += p.pos.length / 3;
    i += p.ind.length;
  }
  const triangles = indices.length / 3;
  emit({ positions, normals, colors, indices, ranges, bbox, transparent: batch.transparent, triangles });
  batch.pieces = [];
  batch.verts = 0;
  batch.indices = 0;
  return triangles;
}

/** Transforma vértices intercalados [x,y,z,nx,ny,nz] a mundo Y-up. */
function transformGeometry(
  src: Float32Array,
  m: ArrayLike<number>,
  indices: Uint32Array,
  rgba: [number, number, number, number],
  expressID: number,
): Piece {
  const n = src.length / 6;
  const pos = new Float32Array(n * 3);
  const nrm = new Int8Array(n * 3);
  const col = new Uint8Array(n * 4);

  // matriz columna-mayor 4x4
  const m0 = m[0]!, m1 = m[1]!, m2 = m[2]!;
  const m4 = m[4]!, m5 = m[5]!, m6 = m[6]!;
  const m8 = m[8]!, m9 = m[9]!, m10 = m[10]!;
  const tx = m[12]!, ty = m[13]!, tz = m[14]!;

  for (let k = 0; k < n; k++) {
    const x = src[k * 6]!, y = src[k * 6 + 1]!, z = src[k * 6 + 2]!;
    const nx = src[k * 6 + 3]!, ny = src[k * 6 + 4]!, nz = src[k * 6 + 5]!;
    const wx = m0 * x + m4 * y + m8 * z + tx;
    const wy = m1 * x + m5 * y + m9 * z + ty;
    const wz = m2 * x + m6 * y + m10 * z + tz;
    // Z-up (IFC) -> Y-up (three)
    pos[k * 3] = wx;
    pos[k * 3 + 1] = wz;
    pos[k * 3 + 2] = -wy;

    let ax = m0 * nx + m4 * ny + m8 * nz;
    let ay = m1 * nx + m5 * ny + m9 * nz;
    let az = m2 * nx + m6 * ny + m10 * nz;
    const len = Math.hypot(ax, ay, az) || 1;
    ax /= len; ay /= len; az /= len;
    nrm[k * 3] = Math.round(ax * 127);
    nrm[k * 3 + 1] = Math.round(az * 127);
    nrm[k * 3 + 2] = Math.round(-ay * 127);

    col[k * 4] = rgba[0];
    col[k * 4 + 1] = rgba[1];
    col[k * 4 + 2] = rgba[2];
    col[k * 4 + 3] = rgba[3];
  }

  // Determinante negativo (espejo) => invertir el winding
  const det =
    m0 * (m5 * m10 - m9 * m6) - m4 * (m1 * m10 - m9 * m2) + m8 * (m1 * m6 - m5 * m2);
  const ind = new Uint32Array(indices.length);
  if (det < 0) {
    for (let k = 0; k < indices.length; k += 3) {
      ind[k] = indices[k]!;
      ind[k + 1] = indices[k + 2]!;
      ind[k + 2] = indices[k + 1]!;
    }
  } else {
    ind.set(indices);
  }
  return { pos, nrm, col, ind, expressID };
}

const to8 = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255)));

export async function convertModel(
  api: IfcApiLike,
  modelID: number,
  opts: ConvertOptions,
  emit: EmitChunk,
  onProgress: EmitProgress,
  isCancelled: () => boolean,
  yieldToEventLoop: () => Promise<void>,
): Promise<LoadStats> {
  const t0 = Date.now();

  const types = api
    .GetAllTypesOfModel(modelID)
    .map((t) => ({ id: t.typeID, name: t.typeName.toUpperCase() }))
    .filter((t) => api.IsIfcElement(t.id) && !SKIP.test(t.name))
    .sort((a, b) => tierOf(a.name) - tierOf(b.name));

  const queue: number[] = [];
  for (const t of types) {
    const ids = api.GetLineIDsWithType(modelID, t.id);
    for (let i = 0; i < ids.size(); i++) queue.push(ids.get(i));
  }

  const opaque = new Batch(false);
  const glass = new Batch(true);
  let emitted = 0;
  let chunks = 0;
  let loaded = 0;
  let truncated = false;
  let lastYield = Date.now();
  let lastProgress = 0;

  const flushBatch = (b: Batch) => {
    const tris = flush(b, emit);
    if (tris > 0) {
      chunks++;
      emitted += tris;
    }
  };

  for (let q = 0; q < queue.length; q++) {
    if (isCancelled()) break;
    if (emitted + (opaque.indices + glass.indices) / 3 >= opts.maxTriangles) {
      truncated = true;
      break;
    }

    const expressID = queue[q]!;
    let flat;
    try {
      flat = api.GetFlatMesh(modelID, expressID);
    } catch {
      continue; // elemento con geometría inválida: se omite, no tumba la carga
    }

    let touched = false;
    for (let g = 0; g < flat.geometries.size(); g++) {
      const pg = flat.geometries.get(g);
      if (pg.geomType !== undefined && pg.geomType !== 0) continue; // solo triángulos
      const geom = api.GetGeometry(modelID, pg.geometryExpressID);
      try {
        const verts = api.GetVertexArray(geom.GetVertexData(), geom.GetVertexDataSize());
        const idx = api.GetIndexArray(geom.GetIndexData(), geom.GetIndexDataSize());
        if (verts.length === 0 || idx.length === 0) continue;

        const c = pg.color;
        const hasColor = pg.hasColor !== false;
        const a = c.w;
        const rgba: [number, number, number, number] = hasColor
          ? [to8(c.x), to8(c.y), to8(c.z), to8(a)]
          : [204, 204, 204, 255];
        const batch = rgba[3] < 250 ? glass : opaque;
        const incoming = verts.length / 6;

        if (batch.verts > 0 && batch.verts + incoming > opts.chunkVertices) flushBatch(batch);
        const piece = transformGeometry(verts, pg.flatTransformation, idx, rgba, expressID);
        batch.pieces.push(piece);
        batch.verts += incoming;
        batch.indices += piece.ind.length;
        touched = true;
      } finally {
        geom.delete();
      }
    }
    if (typeof flat.delete === "function") flat.delete();
    if (touched) loaded++;

    // Mantener el worker reactivo (cancelación, mensajes) y emitir progreso sin saturar.
    const now = Date.now();
    if (now - lastProgress > 120) {
      lastProgress = now;
      onProgress((q + 1) / queue.length, emitted);
    }
    if (now - lastYield > 40) {
      lastYield = now;
      await yieldToEventLoop();
    }
  }

  flushBatch(opaque);
  flushBatch(glass);
  onProgress(1, emitted);

  return {
    elements: queue.length,
    elementsLoaded: loaded,
    triangles: emitted,
    chunks,
    truncated,
    ms: Date.now() - t0,
  };
}
