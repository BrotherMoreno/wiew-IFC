# API de View IFC

## `new IfcViewer(options)`
| Opción | Tipo | Defecto | Descripción |
|---|---|---|---|
| `container` | `HTMLElement` | — | Contenedor con tamaño definido |
| `tier` | `'auto'\|'low'\|'mid'\|'high'` | `'auto'` | Perfil de rendimiento |
| `maxTriangles` | `number` | según perfil | Tope antes de degradar |
| `picking` | `boolean` | `false` en `low` | Selección por clic |
| `properties` | `boolean` | `false` | Mantiene el modelo abierto para `getProperties()` (más memoria) |
| `wasmPath` | `string` | CDN jsDelivr | Carpeta (con `/` final) que sirve `web-ifc.wasm` |
| `workerUrl` | `string\|URL` | interno | Autoalojar el worker |
| `background` | `string\|null` | `#eef1f5` | Color CSS, `null` = transparente |

## Métodos
- `load(source): Promise<LoadStats>` — `File | Blob | ArrayBuffer | Uint8Array | string | URL`
- `cancel()` — aborta y libera memoria
- `fitToModel()` · `select(expressID | null)` · `getProperties(expressID)` · `screenshot()` · `clear()` · `dispose()`
- `on(evento, fn)` → devuelve función para desuscribir · `off(evento, fn)`

## Eventos
| Evento | Payload |
|---|---|
| `progress` | `{ phase: 'download'\|'opening'\|'geometry', ratio, triangles }` |
| `loaded` | `{ elements, elementsLoaded, triangles, chunks, truncated, ms }` |
| `truncated` | igual que `loaded` (se alcanzó el tope) |
| `error` | `{ code, message }` — `WASM_INIT_FAILED`, `OPEN_FAILED`, `OUT_OF_MEMORY`, `FETCH_FAILED`, `WORKER_CRASHED`, `UNKNOWN` |
| `select` | `{ expressID } \| null` |

## `<view-ifc>`
Atributos: `src`, `tier`, `max-triangles`, `wasm-path`, `worker-url`, `background`, `properties`.
Eventos DOM: `ifc-progress`, `ifc-loaded`, `ifc-error`, `ifc-select`, `ifc-truncated` (`event.detail`).
La instancia queda en `element.viewer`.

## `enableMessageBridge(viewer, { allowedOrigins })`
Entrada `{ source:'view-ifc', type:'load'|'select'|'fit'|'cancel', … }` · salida `{ source:'view-ifc', type, payload }`.
`allowedOrigins` es obligatorio.

## Autoalojar el WASM
```bash
cp node_modules/@view-ifc/core/dist/web-ifc.wasm public/wasm/
```
```ts
new IfcViewer({ container, wasmPath: '/wasm/' });
```
