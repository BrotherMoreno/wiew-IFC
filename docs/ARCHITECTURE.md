# Arquitectura y elección de lenguaje

## Objetivo
Visualizar IFC de cualquier tamaño en móviles y PCs modestos, sin caídas, y exponerlo como herramienta fácil de conectar (API).

## Decisión de lenguaje

| Opción | Veredicto |
|---|---|
| **C++ → WebAssembly (web-ifc)** para parsear IFC y teselar geometría | ✅ Usado. Núcleo maduro (sólidos extruidos, booleanos, curvas). Reescribirlo es meses de trabajo y riesgo de incompatibilidad |
| **TypeScript** para SDK, worker, render y web component | ✅ Usado. Es el lenguaje de integración de la web: `npm i`, tipos incluidos, corre en móviles sin instalar nada |
| **Rust** (cargo/wasm) | 🔜 Para la **fase 2**: conversor en servidor/CLI y formato de chunks (rendimiento + seguridad de memoria). No para reescribir el kernel geométrico en el MVP |
| Go / Zig | Descartados: sin ventaja frente a Rust/C++ para este caso, ecosistema WASM/geometría menor |

Regla práctica: **lo pesado y numérico en WASM; lo que toca a la persona que integra, en TypeScript.**

## Flujo de datos
```
File/URL ──► Blob ──► [Web Worker]
                         │  OpenModelFromCallback (lectura por rangos, sin copiar el archivo)
                         │  tipos IFC ordenados por prioridad (0 estructura, 1 aberturas, 2 resto)
                         │  GetFlatMesh → transformar a mundo Y-up → fusionar en chunks (≤N vértices)
                         ▼
              postMessage(chunk, transferables)   ← sin copia
                         ▼
[Hilo principal] BufferGeometry por chunk · bbox precalculado · render bajo demanda
```

## Formato de chunk (20 B/vértice)
`positions Float32×3` · `normals Int8×3 (normalizado)` · `colors Uint8×4 (normalizado)` · `indices Uint32` · `ranges [expressID, start, count]` (selección por búsqueda binaria) · `bbox`.

## Garantías anti-caída
1. El archivo no se carga completo en JS (callback por rangos).
2. Elementos con geometría inválida se omiten (try/catch por elemento).
3. Tope de triángulos por perfil → carga parcial + evento `truncated`.
4. Errores clasificados (`OUT_OF_MEMORY`, `WORKER_CRASHED`, …) y worker aislado: si muere, la página sigue viva.
5. `webglcontextlost` capturado y reportado.
6. Cancelación inmediata con `terminate()`.

## Por qué la selección se desactiva en `low`
Raycast exige conservar los arrays en CPU (duplica memoria). En `low` se liberan tras subirlos a la GPU.
