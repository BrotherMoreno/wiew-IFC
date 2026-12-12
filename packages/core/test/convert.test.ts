import assert from 'node:assert/strict';
import { openSync, readSync, fstatSync, closeSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import * as WebIFC from 'web-ifc';
import { convertModel, tierOf, type IfcApiLike } from '../src/worker/convert';
import type { ChunkData } from '../src/protocol';

const here = dirname(fileURLToPath(import.meta.url));
const file = join(here, 'fixtures', 'example.ifc');

const api = new WebIFC.IfcAPI();
await api.Init(undefined, true);

/** Lectura por rangos, igual que en el worker (el archivo no se carga entero). */
function openByRanges(): number {
  const fd = openSync(file, 'r');
  const size = fstatSync(fd).size;
  const id = api.OpenModelFromCallback((offset, len) => {
    const n = Math.max(0, Math.min(len, size - offset));
    const buf = new Uint8Array(n);
    readSync(fd, buf, 0, n, offset);
    return buf;
  }, { COORDINATE_TO_ORIGIN: true });
  (openByRanges as any).fd = fd;
  return id;
}

const tick = () => new Promise<void>((r) => setTimeout(r, 0));

async function run(maxTriangles: number, cancelAfter = Infinity) {
  const id = openByRanges();
  assert.ok(id >= 0, 'el modelo debe abrirse');
  const chunks: ChunkData[] = [];
  let progress = 0;
  const stats = await convertModel(
    api as unknown as IfcApiLike,
    id,
    { chunkVertices: 20_000, maxTriangles },
    (c) => chunks.push(c),
    (r) => { progress = r; },
    () => chunks.length >= cancelAfter,
    tick,
  );
  api.CloseModel(id);
  closeSync((openByRanges as any).fd);
  return { chunks, stats, progress };
}

// 1) conversión completa
{
  const { chunks, stats, progress } = await run(Infinity);
  assert.ok(chunks.length > 0, 'debe emitir chunks');
  assert.ok(stats.triangles > 0, 'debe haber triángulos');
  assert.equal(stats.truncated, false);
  assert.equal(progress, 1);
  let tris = 0;
  for (const c of chunks) {
    const nv = c.positions.length / 3;
    assert.equal(c.normals.length, nv * 3);
    assert.equal(c.colors.length, nv * 4);
    assert.equal(c.indices.length % 3, 0);
    for (const i of c.indices) assert.ok(i < nv, 'índice fuera de rango');
    assert.ok(c.positions.every(Number.isFinite), 'posiciones finitas');
    assert.ok(c.bbox.every(Number.isFinite), 'bbox finita');
    // los rangos deben cubrir exactamente todos los índices
    let covered = 0;
    for (let r = 0; r < c.ranges.length; r += 3) covered += c.ranges[r + 2]!;
    assert.equal(covered, c.indices.length, 'ranges cubren los índices');
    tris += c.triangles;
  }
  assert.equal(tris, stats.triangles);
  console.log(`OK completa: ${stats.elementsLoaded}/${stats.elements} elementos, ${stats.triangles} triángulos, ${stats.chunks} chunks, ${stats.ms} ms`);
}

// 2) tope de triángulos => degradación controlada
{
  const { stats } = await run(500);
  assert.equal(stats.truncated, true);
  console.log(`OK tope: truncated=true con ${stats.triangles} triángulos`);
}

// 3) cancelación
{
  const { stats } = await run(Infinity, 1);
  assert.ok(stats.chunks >= 1);
  console.log('OK cancelación');
}

// 4) prioridad por tipo
assert.equal(tierOf('IFCWALLSTANDARDCASE'), 0);
assert.equal(tierOf('IFCDOOR'), 1);
assert.equal(tierOf('IFCFURNISHINGELEMENT'), 2);
console.log('OK prioridades');
console.log('Todas las pruebas pasaron');
