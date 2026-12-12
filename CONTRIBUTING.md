# Contribuir a View IFC
1. Haz fork y crea una rama: `feat/lo-que-sea` o `fix/lo-que-sea`.
2. `npm install` · `npm run dev` (demo) · `npm test` · `npm run typecheck`.
3. Commits en formato [Conventional Commits](https://www.conventionalcommits.org/es/) (`feat:`, `fix:`, `docs:`, `perf:`…).
4. Si cambias el rendimiento/memoria, incluye números (modelo, dispositivo, antes/después).
5. Abre el PR contra `main`; el CI debe pasar (typecheck + build + tests).

Principios: **nunca** cargar el archivo completo en el heap de JS, **nunca** bloquear el hilo principal, **siempre** degradar en vez de caerse.
