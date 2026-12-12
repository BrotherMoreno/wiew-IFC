# Guía para Claude Code — View IFC
- Comandos: `npm install` · `npm run dev` · `npm test` · `npm run typecheck` · `npm run build` · `npm run release:check`.
- Código del SDK: `packages/core/src` (`viewer.ts` render/hilo principal, `worker/` conversión, `protocol.ts` mensajes, `device.ts` perfiles).
- La conversión (`worker/convert.ts`) es independiente del entorno y se prueba en Node con `packages/core/test/fixtures/example.ifc`.
- Lee `PROMPT.md` para las reglas no negociables y el orden de tareas.
- No subas modelos IFC confidenciales al repo.
