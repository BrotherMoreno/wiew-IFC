#!/usr/bin/env bash
# Crea el repo en GitHub, configura topics/labels y sube el código. Requiere: gh auth login
set -euo pipefail
OWNER="${OWNER:-BrotherMoreno}"
REPO="${REPO:-view-ifc}"
DESC="Visor IFC embebible (SDK + web component + iframe API) optimizado para móviles y PCs de gama baja. WebAssembly + three.js."

[ -d .git ] || { git init -b main; git add -A; git commit -m "feat: View IFC v0.1.0"; }

gh repo create "$OWNER/$REPO" --public --description "$DESC" --source . --remote origin --push \
  || { git remote add origin "https://github.com/$OWNER/$REPO.git" 2>/dev/null || true; git push -u origin main; }

gh repo edit "$OWNER/$REPO" --enable-discussions --enable-issues \
  --add-topic ifc --add-topic bim --add-topic openbim --add-topic ifc-viewer --add-topic webassembly \
  --add-topic threejs --add-topic web-component --add-topic typescript --add-topic web-worker \
  --add-topic low-end-devices --add-topic mobile --add-topic aec --add-topic buildingsmart

for l in "perf:0e8a16" "memory:d93f0b" "mobile:1d76db" "worker:5319e7" "wasm:fbca04" "docs:0075ca"; do
  gh label create "${l%%:*}" --color "${l##*:}" --repo "$OWNER/$REPO" 2>/dev/null || true
done

echo "Repo listo: https://github.com/$OWNER/$REPO"
echo "Falta: Settings → Pages (Source: GitHub Actions) y el secreto NPM_TOKEN."
echo "Primer release:  git tag v0.1.0 && git push origin --tags"
