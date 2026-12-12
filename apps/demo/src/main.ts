import { IfcViewer, enableMessageBridge, detectTier, type Tier } from '@view-ifc/core';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const params = new URLSearchParams(location.search);
const embed = params.has('embed');
if (embed) document.body.classList.add('embed');

const tierSel = $<HTMLSelectElement>('tier');
if (params.get('tier')) tierSel.value = params.get('tier')!;

const statusEl = $('status');
const bar = statusEl.querySelector('#bar > i') as HTMLElement;
const setStatus = (text: string) => { statusEl.firstChild!.textContent = text; };

let viewer: IfcViewer;
const base = import.meta.env.BASE_URL;

function create() {
  viewer?.dispose();
  const tier = tierSel.value as Tier | 'auto';
  viewer = new IfcViewer({
    container: $('viewer'),
    tier,
    wasmPath: new URL(base, location.href).href, // web-ifc.wasm autoalojado en /public
    properties: true,
  });
  viewer.on('progress', (p) => {
    bar.style.width = `${Math.round(p.ratio * 100)}%`;
    const label = p.phase === 'download' ? 'Descargando' : p.phase === 'opening' ? 'Abriendo' : 'Procesando geometría';
    setStatus(`${label}… ${Math.round(p.ratio * 100)}% · ${p.triangles.toLocaleString()} triángulos`);
  });
  viewer.on('loaded', (s) => {
    bar.style.width = '100%';
    setStatus(`Listo en ${(s.ms / 1000).toFixed(1)} s · ${s.elementsLoaded}/${s.elements} elementos · ${s.triangles.toLocaleString()} triángulos · perfil ${viewer.tier}${s.truncated ? ' · carga parcial (tope del perfil)' : ''}`);
  });
  viewer.on('error', (e) => setStatus(`Error [${e.code}]: ${e.message}`));
  viewer.on('select', async (s) => {
    if (!s) return;
    try {
      const props = (await viewer.getProperties(s.expressID)) as { Name?: { value?: string }; GlobalId?: { value?: string } };
      setStatus(`#${s.expressID} · ${props.Name?.value ?? 'sin nombre'} · ${props.GlobalId?.value ?? ''}`);
    } catch { setStatus(`Seleccionado #${s.expressID}`); }
  });
  if (embed) {
    const origins = (params.get('origins') ?? '').split(',').filter(Boolean);
    if (origins.length) enableMessageBridge(viewer, { allowedOrigins: origins });
  }
}
create();
if (!params.get('tier')) setStatus(`Perfil detectado: ${detectTier()}. Arrastra un archivo .ifc o usa “Abrir .ifc”.`);

const open = (src: File | string) => viewer.load(src).catch(() => { /* el error ya se muestra */ });
$<HTMLInputElement>('file').addEventListener('change', (e) => {
  const f = (e.target as HTMLInputElement).files?.[0];
  if (f) open(f);
});
$('fit').addEventListener('click', () => viewer.fitToModel());
$('cancel').addEventListener('click', () => { viewer.cancel(); setStatus('Carga cancelada.'); });
tierSel.addEventListener('change', create);

const drop = $('drop');
addEventListener('dragover', (e) => { e.preventDefault(); drop.style.display = 'grid'; });
addEventListener('dragleave', (e) => { if (e.target === drop) drop.style.display = 'none'; });
addEventListener('drop', (e: DragEvent) => {
  e.preventDefault(); drop.style.display = 'none';
  const f = e.dataTransfer?.files?.[0];
  if (f) open(f);
});

const url = params.get('url');
if (url) open(url);
