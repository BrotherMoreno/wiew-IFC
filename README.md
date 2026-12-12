<div align="center">

# View IFC

**Visor IFC embebible, tipo API, pensado para móviles y PCs de gama baja.**

[![CI](https://github.com/BrotherMoreno/view-ifc/actions/workflows/ci.yml/badge.svg)](https://github.com/BrotherMoreno/view-ifc/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/@view-ifc/core)](https://www.npmjs.com/package/@view-ifc/core)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Demo](https://img.shields.io/badge/demo-GitHub%20Pages-orange)](https://brothermoreno.github.io/view-ifc/)

</div>

View IFC convierte un `.ifc` en geometría compacta **mientras lo lee**, dentro de un Web Worker, y la dibuja con three.js. Lo importante no es solo que abra archivos grandes, sino que **no se caiga**: si el dispositivo no alcanza, degrada la carga en vez de reventar la pestaña.

> Estado: **v0.1 (MVP)**. El pipeline de conversión está probado en Node con un IFC real; la parte de render (three.js + worker) debe validarse en tus dispositivos objetivo. Ver [Limitaciones](#limitaciones-honestas).

## Cómo logra cargar modelos pesados en equipos modestos

| Técnica | Efecto |
|---|---|
| Lectura del IFC **por rangos** (`Blob.slice` desde el worker) | El archivo nunca se copia entero al heap de JS |
| Todo el trabajo pesado en un **Web Worker** (web-ifc, C++ → WebAssembly) | La interfaz no se congela |
| **Carga progresiva por prioridad**: estructura → aberturas → resto (mobiliario, MEP) | Ves el edificio en segundos; lo accesorio llega después |
| **Presupuesto de triángulos por perfil** (`low`/`mid`/`high`) | Si se alcanza el tope, se omite lo menos importante y se avisa (`truncated`) |
| Chunks compactos: pos `float32` + normal `int8` + color `uint8` = **20 B/vértice** (vs 36) | ~45 % menos memoria en datos de vértice que el formato ingenuo |
| Geometría fusionada en chunks (80k–300k vértices) | Pocos draw calls, frustum culling por chunk |
| Render **bajo demanda** + resolución dinámica al mover la cámara | Menos batería y calor; fluido en GPU débiles |
| Sin `SharedArrayBuffer` (WASM de 1 hilo) | No exige cabeceras COOP/COEP: se integra en cualquier sitio |
| `cancel()` = `worker.terminate()` | Libera al instante toda la memoria WASM |

## Instalación

```bash
npm i @view-ifc/core three
```

`three` es *peer dependency*. El WASM de web-ifc se carga por defecto desde jsDelivr; para autoalojarlo copia `node_modules/@view-ifc/core/dist/web-ifc.wasm` a tu carpeta pública y pasa `wasmPath` (ver [API](docs/API.md)).

## Tres formas de conectarlo

### 1) Web component (lo más fácil)

```html
<script type="module">import '@view-ifc/core/element';</script>

<view-ifc src="/modelos/edificio.ifc" tier="auto" style="height:70vh"></view-ifc>

<script>
  const el = document.querySelector('view-ifc');
  el.addEventListener('ifc-progress', (e) => console.log(e.detail.ratio));
  el.addEventListener('ifc-loaded',   (e) => console.log(e.detail));   // estadísticas
  el.addEventListener('ifc-error',    (e) => console.error(e.detail)); // { code, message }
</script>
```

### 2) SDK (control total)

```ts
import { IfcViewer } from '@view-ifc/core';

const viewer = new IfcViewer({
  container: document.getElementById('visor')!,
  tier: 'auto',            // 'low' | 'mid' | 'high' | 'auto'
  wasmPath: '/wasm/',      // carpeta con web-ifc.wasm (autoalojado)
  properties: true,        // habilita getProperties()
});

viewer.on('progress', (p) => console.log(p.phase, p.ratio, p.triangles));
viewer.on('truncated', (s) => console.warn('Carga parcial por tope del perfil', s));
viewer.on('select', async (s) => s && console.log(await viewer.getProperties(s.expressID)));

await viewer.load(fileOrUrlOrBuffer); // File | Blob | ArrayBuffer | Uint8Array | string | URL
```

### 3) `<iframe>` + `postMessage` (cualquier stack, sin instalar nada)

```html
<iframe id="v" src="https://tu-dominio/view-ifc/?embed&origins=https://tu-app.com" allow="fullscreen"></iframe>
<script>
  const v = document.getElementById('v');
  v.contentWindow.postMessage({ source: 'view-ifc', type: 'load', url: 'https://…/modelo.ifc' }, '*');
  addEventListener('message', (e) => {
    if (e.data?.source === 'view-ifc') console.log(e.data.type, e.data.payload);
  });
</script>
```

Mensajes de entrada: `load`, `select`, `fit`, `cancel`. Salida: `progress`, `loaded`, `error`, `select`. El puente **exige** `allowedOrigins`.

## Perfiles de rendimiento

| Perfil | Tope de triángulos | Chunk | Antialias | Selección | Se elige cuando |
|---|---|---|---|---|---|
| `low`  | 2,5 M | 80k vért. | no | no (libera copia CPU) | ≤2 GB RAM, ≤2 núcleos, móvil con ≤4 GB |
| `mid`  | 8 M | 160k | no | sí | móviles medios, PCs de 4 núcleos o ≤4 GB |
| `high` | 20 M | 300k | sí | sí | PC con ≥8 GB y ≥5 núcleos |

Puedes forzar `tier` y `maxTriangles`. El tope **no es un error**: es la forma de no caerse. El evento `truncated` te permite avisar al usuario o sugerir un perfil mayor.

## Desarrollo

```bash
git clone https://github.com/BrotherMoreno/view-ifc && cd view-ifc
npm install
npm run dev          # demo en http://localhost:5173
npm test             # prueba de conversión con un IFC real (Node)
npm run typecheck
npm run build
```

Estructura: `packages/core` (SDK, worker, web component) · `apps/demo` (demo Vite) · `docs/` · `.github/` (CI, Pages, releases, CodeQL).

## Releases y tags

```bash
# 1) sube la versión en packages/core/package.json y CHANGELOG.md
git commit -am "chore: release 0.1.0"
git tag v0.1.0 && git push origin main --tags   # dispara release.yml
```

El workflow verifica que el tag coincida con la versión, corre typecheck + build + tests, publica en npm (con *provenance*) y crea el GitHub Release con el `.tgz` y el zip de la demo. Más detalles en [docs/GITHUB_SETUP.md](docs/GITHUB_SETUP.md).

## Limitaciones honestas

- **"Sin importar el tamaño" tiene un techo físico**: el WASM es de 32 bits (≤4 GB) y los móviles matan pestañas por memoria. Por eso el diseño es *degradación controlada*, no carga ilimitada. Para modelos de cientos de MB en móviles, la solución real es **preconvertir en servidor** (ver [ROADMAP](docs/ROADMAP.md)).
- v0.1 **fusiona geometría repetida** (no hace instancing en GPU), así que muchos elementos idénticos cuestan memoria. Es la mejora de rendimiento más grande pendiente.
- Sin LOD ni oclusión todavía; la selección usa *raycast* en CPU (desactivada en `low`).
- Cobertura IFC = la de [web-ifc](https://github.com/ThatOpen/engine_web-ifc) (IFC2x3/IFC4 geometría habitual; casos extremos pueden fallar y se omiten sin tumbar la carga).

## Licencias

MIT (este proyecto). Dependencias: `web-ifc` (MPL-2.0) y `three` (MIT). El `web-ifc.wasm` incluido se rige por la MPL-2.0.
