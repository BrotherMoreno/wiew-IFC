import type { IfcViewer } from './viewer';

export interface BridgeOptions {
  /** Orígenes autorizados a controlar el visor. Obligatorio: no hay valor por defecto inseguro. */
  allowedOrigins: string[];
  /** Ventana a la que se envían los eventos (por defecto window.parent). */
  target?: Window;
}

/**
 * API por postMessage para usar View IFC dentro de un <iframe> desde cualquier stack.
 *
 * Entrada:  { source:'view-ifc', type:'load', url } | { type:'select', expressID } | { type:'fit' } | { type:'cancel' }
 * Salida:   { source:'view-ifc', type:'progress'|'loaded'|'error'|'select', payload }
 */
export function enableMessageBridge(viewer: IfcViewer, options: BridgeOptions): () => void {
  const allowed = new Set(options.allowedOrigins);
  if (allowed.size === 0) throw new Error('enableMessageBridge: allowedOrigins no puede estar vacío.');
  const target = options.target ?? window.parent;
  const post = (type: string, payload: unknown, origin: string) =>
    target.postMessage({ source: 'view-ifc', type, payload }, origin);

  let lastOrigin = [...allowed][0]!;

  const onMessage = (ev: MessageEvent) => {
    if (!allowed.has(ev.origin)) return;
    const d = ev.data as { source?: string; type?: string; url?: string; expressID?: number };
    if (!d || d.source !== 'view-ifc') return;
    lastOrigin = ev.origin;
    switch (d.type) {
      case 'load': if (typeof d.url === 'string') viewer.load(d.url).catch(() => {}); break;
      case 'select': if (typeof d.expressID === 'number') viewer.select(d.expressID); break;
      case 'fit': viewer.fitToModel(); break;
      case 'cancel': viewer.cancel(); break;
    }
  };
  window.addEventListener('message', onMessage);

  const offs = [
    viewer.on('progress', (p) => post('progress', p, lastOrigin)),
    viewer.on('loaded', (p) => post('loaded', p, lastOrigin)),
    viewer.on('error', (p) => post('error', p, lastOrigin)),
    viewer.on('select', (p) => post('select', p, lastOrigin)),
  ];
  return () => { window.removeEventListener('message', onMessage); offs.forEach((o) => o()); };
}
