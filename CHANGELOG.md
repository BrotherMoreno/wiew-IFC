# Changelog
Formato basado en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/) y [SemVer](https://semver.org/lang/es/).

## [0.1.0] - 2026-12-11
### Añadido
- SDK `IfcViewer` con carga progresiva por prioridad (estructura → aberturas → resto).
- Lectura del IFC por rangos (el archivo no se copia entero a la memoria de JS).
- Chunks compactos (20 B/vértice) con normales int8 y color uint8.
- Perfiles de rendimiento `low | mid | high` con presupuesto de triángulos y degradación controlada.
- Render bajo demanda y resolución dinámica durante la interacción.
- Web component `<view-ifc>` y puente `postMessage` para `<iframe>`.
- Selección por clic y `getProperties()`.
- Demo (Vite) y pruebas de conversión en Node con un IFC real.
