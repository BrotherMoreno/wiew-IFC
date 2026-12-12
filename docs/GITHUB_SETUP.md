# Subir a GitHub: repositorio, topics, tags y secretos

## 1) Crear el repo y subir (con GitHub CLI)
```bash
bash scripts/setup-github.sh        # crea BrotherMoreno/view-ifc, topics, labels y hace push
```
(o manualmente: crea el repo vacío `view-ifc` y `git remote add origin … && git push -u origin main`).

## 2) Ajustes que NO se pueden dejar en el código
| Dónde | Qué |
|---|---|
| Settings → Pages | Source: **GitHub Actions** |
| Settings → Secrets → Actions | `NPM_TOKEN` (token *Automation* de npmjs.com) |
| Settings → Code security | Activar *Private vulnerability reporting*, Dependabot alerts y CodeQL |
| Settings → Branches | Proteger `main`: exigir el check **CI / build-test** |

## 3) Descripción y topics del repositorio
**Descripción:** `Visor IFC embebible (SDK + web component + iframe API) optimizado para móviles y PCs de gama baja. WebAssembly + three.js.`

**Topics:** `ifc` `bim` `openbim` `ifc-viewer` `webassembly` `threejs` `web-component` `typescript` `web-worker` `low-end-devices` `mobile` `aec` `buildingsmart`

### Topics/etiquetas por "app" del proyecto
| App | Qué es | Topics sugeridos (para su README/paquete) |
|---|---|---|
| `@view-ifc/core` | SDK + worker (npm) | `ifc` `bim` `sdk` `typescript` `webassembly` |
| `<view-ifc>` | Web component | `web-component` `custom-elements` `ifc-viewer` |
| Puente iframe | API `postMessage` | `iframe` `postmessage` `embed` |
| `apps/demo` | Demo en Pages | `demo` `vite` `github-pages` |

En npm, las `keywords` ya están en `packages/core/package.json`.

## 4) Esquema de tags (SemVer)
| Tag | Efecto |
|---|---|
| `v0.1.0` | Release estable → npm `latest` + GitHub Release |
| `v0.2.0-beta.1` | Prerelease → npm `next` + GitHub Release marcado *prerelease* |
| `v0.1.1` | Parche |

Flujo:
```bash
npm version 0.1.0 -w @view-ifc/core --no-git-tag-version   # o editar package.json
git commit -am "chore: release 0.1.0"
git tag v0.1.0
git push origin main --tags
```
`release.yml` aborta si el tag no coincide con la versión del paquete.
Si más adelante separas apps con versiones propias, usa prefijos: `core-v1.2.0`, `demo-v0.3.0` (y filtra `on.push.tags` en cada workflow).

## 5) Workflows incluidos
| Archivo | Cuándo | Qué hace |
|---|---|---|
| `ci.yml` | push/PR | typecheck + build + tests en Node 20 y 22, sube la demo como artefacto |
| `pages.yml` | push a `main` | Publica la demo en GitHub Pages |
| `release.yml` | tag `v*.*.*` | Verifica versión, prueba, publica en npm (provenance) y crea el Release |
| `codeql.yml` | push/PR/semanal | Análisis de seguridad |
| `dependency-review.yml` | PR | Bloquea dependencias con vulnerabilidades altas |
| `dependabot.yml` | semanal | PRs de actualización (npm + Actions) |
