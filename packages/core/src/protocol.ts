/** Mensajes y tipos compartidos entre el hilo principal y el worker. */

export type Tier = 'low' | 'mid' | 'high';

export type ErrorCode =
  | 'WASM_INIT_FAILED'
  | 'OPEN_FAILED'
  | 'OUT_OF_MEMORY'
  | 'FETCH_FAILED'
  | 'WORKER_CRASHED'
  | 'UNKNOWN';

export interface WorkerSettings {
  /** Máximo de vértices por chunk (menos draw calls vs. mejor culling). */
  chunkVertices: number;
  /** Tope de triángulos; al alcanzarlo se detiene la carga (degradación controlada). */
  maxTriangles: number;
  /** Mantener el modelo abierto en el worker para getProperties(). */
  keepModelOpen: boolean;
  /** Carpeta (con "/" final) desde donde se sirve web-ifc.wasm. */
  wasmPath: string;
}

export interface ChunkData {
  /** xyz en Y-up, float32. */
  positions: Float32Array;
  /** xyz normalizado en int8 (3 bytes por vértice). */
  normals: Int8Array;
  /** rgba en uint8 (4 bytes por vértice). */
  colors: Uint8Array;
  indices: Uint32Array;
  /** Tripletas [expressID, indexStart, indexCount] para selección. */
  ranges: Uint32Array;
  /** [minX,minY,minZ,maxX,maxY,maxZ] */
  bbox: Float32Array;
  transparent: boolean;
  triangles: number;
}

export interface LoadStats {
  /** Elementos IFC con geometría candidata. */
  elements: number;
  elementsLoaded: number;
  triangles: number;
  chunks: number;
  /** true si se alcanzó el tope de triángulos y se omitieron elementos de baja prioridad. */
  truncated: boolean;
  ms: number;
}

export type WorkerIn =
  | { type: 'load'; blob: Blob; settings: WorkerSettings }
  | { type: 'cancel' }
  | { type: 'properties'; requestId: number; expressID: number }
  | { type: 'close' };

export type WorkerOut =
  | { type: 'ready' }
  | { type: 'progress'; phase: 'opening' | 'geometry'; ratio: number; triangles: number }
  | { type: 'chunk'; chunk: ChunkData }
  | { type: 'done'; stats: LoadStats }
  | { type: 'error'; code: ErrorCode; message: string }
  | { type: 'properties'; requestId: number; data: unknown };
