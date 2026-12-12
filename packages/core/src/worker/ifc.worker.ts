/// <reference lib="webworker" />
import * as WebIFC from 'web-ifc';
import { convertModel, type IfcApiLike } from './convert';
import type { ErrorCode, WorkerIn, WorkerOut } from '../protocol';

const ctx = self as unknown as DedicatedWorkerGlobalScope;
const send = (msg: WorkerOut, transfer: Transferable[] = []) => ctx.postMessage(msg, transfer);

let api: WebIFC.IfcAPI | null = null;
let initializedFor = '';
let modelID = -1;
let cancelled = false;

async function ensureApi(wasmPath: string): Promise<WebIFC.IfcAPI> {
  if (api && initializedFor === wasmPath) return api;
  const a = new WebIFC.IfcAPI();
  // Un solo hilo: no exige COOP/COEP ni SharedArrayBuffer => se integra en cualquier sitio.
  await a.Init((path: string) => wasmPath + path, true);
  api = a;
  initializedFor = wasmPath;
  return a;
}

function classify(e: unknown): { code: ErrorCode; message: string } {
  const message = e instanceof Error ? e.message : String(e);
  if (/memory|alloc|abort|oom|RangeError/i.test(message)) return { code: 'OUT_OF_MEMORY', message };
  return { code: 'UNKNOWN', message };
}

function closeModel() {
  if (api && modelID >= 0) {
    try { api.CloseModel(modelID); } catch { /* ya cerrado */ }
  }
  modelID = -1;
}

ctx.onmessage = async (ev: MessageEvent<WorkerIn>) => {
  const msg = ev.data;

  if (msg.type === 'cancel') { cancelled = true; return; }

  if (msg.type === 'close') { closeModel(); return; }

  if (msg.type === 'properties') {
    try {
      if (!api || modelID < 0) throw new Error('Modelo no disponible (activa la opción "properties").');
      const line = api.GetLine(modelID, msg.expressID, true);
      send({ type: 'properties', requestId: msg.requestId, data: JSON.parse(JSON.stringify(line, (_k, v) => (typeof v === 'bigint' ? Number(v) : v))) });
    } catch (e) {
      send({ type: 'properties', requestId: msg.requestId, data: { error: String(e) } });
    }
    return;
  }

  if (msg.type === 'load') {
    cancelled = false;
    closeModel();
    const { blob, settings } = msg;

    let a: WebIFC.IfcAPI;
    try {
      a = await ensureApi(settings.wasmPath);
    } catch (e) {
      send({ type: 'error', code: 'WASM_INIT_FAILED', message: `No se pudo iniciar web-ifc.wasm en "${settings.wasmPath}": ${String(e)}` });
      return;
    }

    try {
      send({ type: 'progress', phase: 'opening', ratio: 0, triangles: 0 });
      // Lectura bajo demanda por rangos: el archivo NO se copia entero al heap de JS.
      const reader = new FileReaderSync();
      const loadCb = (offset: number, size: number) =>
        new Uint8Array(reader.readAsArrayBuffer(blob.slice(offset, offset + size)));

      modelID = a.OpenModelFromCallback(loadCb, { COORDINATE_TO_ORIGIN: true });
      if (modelID < 0) {
        send({ type: 'error', code: 'OPEN_FAILED', message: 'El archivo no es un IFC válido o está dañado.' });
        return;
      }

      const stats = await convertModel(
        a as unknown as IfcApiLike,
        modelID,
        { chunkVertices: settings.chunkVertices, maxTriangles: settings.maxTriangles },
        (chunk) =>
          send({ type: 'chunk', chunk }, [
            chunk.positions.buffer,
            chunk.normals.buffer,
            chunk.colors.buffer,
            chunk.indices.buffer,
            chunk.ranges.buffer,
            chunk.bbox.buffer,
          ]),
        (ratio, triangles) => send({ type: 'progress', phase: 'geometry', ratio, triangles }),
        () => cancelled,
        () => new Promise<void>((r) => setTimeout(r, 0)),
      );

      if (!settings.keepModelOpen) closeModel();
      send({ type: 'done', stats });
    } catch (e) {
      closeModel();
      const { code, message } = classify(e);
      send({ type: 'error', code, message });
    }
  }
};

send({ type: 'ready' });
