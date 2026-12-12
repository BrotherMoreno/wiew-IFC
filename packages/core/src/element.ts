import { IfcViewer, type ViewerOptions } from './viewer';
import type { Tier } from './protocol';

/**
 * <view-ifc src="modelo.ifc" tier="auto" max-triangles="3000000" wasm-path="/wasm/" background="#fff"></view-ifc>
 * Eventos: ifc-progress, ifc-loaded, ifc-error, ifc-select, ifc-truncated (detail = payload).
 */
export class ViewIfcElement extends HTMLElement {
  static observedAttributes = ['src'];
  viewer: IfcViewer | null = null;

  connectedCallback() {
    if (this.viewer) return;
    if (!this.style.display) this.style.display = 'block';
    if (!this.style.minHeight) this.style.minHeight = '320px';

    const opts: ViewerOptions = {
      container: this,
      tier: (this.getAttribute('tier') as Tier | 'auto') ?? 'auto',
      maxTriangles: this.hasAttribute('max-triangles') ? Number(this.getAttribute('max-triangles')) : undefined,
      wasmPath: this.getAttribute('wasm-path') ?? undefined,
      workerUrl: this.getAttribute('worker-url') ?? undefined,
      background: this.getAttribute('background') ?? undefined,
      properties: this.hasAttribute('properties'),
    };
    const v = (this.viewer = new IfcViewer(opts));
    const fwd = (name: string) => (detail: unknown) =>
      this.dispatchEvent(new CustomEvent(`ifc-${name}`, { detail, bubbles: true, composed: true }));
    v.on('progress', fwd('progress'));
    v.on('loaded', fwd('loaded'));
    v.on('error', fwd('error'));
    v.on('select', fwd('select'));
    v.on('truncated', fwd('truncated'));

    const src = this.getAttribute('src');
    if (src) v.load(src).catch(() => {});
  }

  attributeChangedCallback(name: string, _old: string | null, value: string | null) {
    if (name === 'src' && value && this.viewer) this.viewer.load(value).catch(() => {});
  }

  disconnectedCallback() {
    this.viewer?.dispose();
    this.viewer = null;
  }
}

if (!customElements.get('view-ifc')) customElements.define('view-ifc', ViewIfcElement);
