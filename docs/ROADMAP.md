# Roadmap

## v0.2 — rendimiento real en móviles
- [ ] **Instancing**: reutilizar `geometryExpressID` repetido (`InstancedMesh`) en vez de duplicar vértices.
- [ ] Medición automática: `performance.memory` / eventos de presión de memoria → bajar de perfil en caliente.
- [ ] Pruebas en navegador (Playwright) con modelos de 10/50/200 MB.

## v0.3 — escala
- [ ] **Conversor en Rust** (CLI + servidor) IFC → formato de chunks/tiles (`.vifc`) con meshopt/quantización.
- [ ] Carga por tiles con *streaming* y LOD (solo se piden los chunks visibles).
- [ ] API REST: `POST /convert`, `GET /models/:id/tiles/:n` (para IFC de cientos de MB en móvil).

## v0.4 — producto
- [ ] Planos de corte, ocultar/aislar por tipo, árbol espacial (IfcProject → IfcStorey).
- [ ] Mediciones, vistas guardadas, exportar a glTF.
- [ ] Paquete React/Vue wrappers.
