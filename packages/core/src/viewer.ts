import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { BUDGETS, DEFAULT_WASM_PATH, detectTier } from './device';
import type { ChunkData, ErrorCode, LoadStats, Tier, WorkerIn, WorkerOut } from './protocol';

export type IfcSource = File | Blob | ArrayBuffer | Uint8Array | string | URL;

export interface ViewerOptions {
  container: HTMLElement;
  /** 'auto' detecta la gama del dispositivo. */
  tier?: Tier | 'auto';
  /** Sobrescribe el tope de triángulos del tier. */
  maxTriangles?: number;
  /** Habilita selección por clic. Por defecto: sí, salvo en tier 'low'. */
  picking?: boolean;
  /** Mantiene el modelo abierto para getProperties(). Consume más memoria. */
  properties?: boolean;
  /** Carpeta (con "/" final) que sirve web-ifc.wasm. Por defecto: CDN jsDelivr. */
  wasmPath?: string;
  /** URL del worker si lo autoaloja. */
  workerUrl?: string | URL;
  /** Color CSS de fondo; null = transparente. */
  background?: string | null;
}

export interface ProgressInfo { phase: 'download' | 'opening' | 'geometry'; ratio: number; triangles: number }
export interface ViewerError { code: ErrorCode; message: string }
export interface SelectionInfo { expressID: number }

export interface ViewerEventMap {
  progress: ProgressInfo;
  loaded: LoadStats;
  error: ViewerError;
  select: SelectionInfo | null;
  /** Se emite cuando se llega al tope de triángulos y se omite geometría de baja prioridad. */
  truncated: LoadStats;
}

type Listener<T> = (payload: T) => void;

interface ChunkMesh {
  mesh: THREE.Mesh;
  ranges: Uint32Array;
}

export class IfcViewer {
  readonly tier: Tier;
  private readonly opts: ViewerOptions;
  private readonly budget;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly controls: OrbitControls;
  private readonly root = new THREE.Group();
  private readonly raycaster = new THREE.Raycaster();
  private readonly listeners = new Map<keyof ViewerEventMap, Set<Listener<any>>>();
  private readonly matOpaque: THREE.MeshLambertMaterial;
  private readonly matGlass: THREE.MeshLambertMaterial;
  private readonly highlight: THREE.Mesh;
  private readonly bounds = new THREE.Box3();
  private readonly chunks: ChunkMesh[] = [];
  private readonly ro: ResizeObserver;

  private worker: Worker | null = null;
  private pickingOn: boolean;
  private dirty = true;
  private interacting = false;
  private idleTimer = 0;
  private disposed = false;
  private fitted = false;
  private requestSeq = 1;
  private pending = new Map<number, (data: unknown) => void>();
  private downloadAbort: AbortController | null = null;
  private pointerDown: { x: number; y: number } | null = null;

  constructor(options: ViewerOptions) {
    this.opts = options;
    this.tier = options.tier && options.tier !== 'auto' ? options.tier : detectTier();
    this.budget = BUDGETS[this.tier];
    this.pickingOn = options.picking ?? this.budget.picking;

    const { container } = options;
    if (getComputedStyle(container).position === 'static') container.style.position = 'relative';

    this.renderer = new THREE.WebGLRenderer({
      antialias: this.budget.antialias,
      alpha: options.background === null,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    });
    this.renderer.domElement.style.cssText = 'display:block;width:100%;height:100%;touch-action:none;outline:none';
    container.appendChild(this.renderer.domElement);
    if (options.background !== null) this.scene.background = new THREE.Color(options.background ?? '#eef1f5');

    this.camera = new THREE.PerspectiveCamera(50, 1, 0.1, 10_000);
    this.camera.position.set(30, 25, 30);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = false; // sin animación continua => render solo bajo demanda
    this.controls.addEventListener('change', () => this.requestRender());
    this.controls.addEventListener('start', () => this.setInteracting(true));
    this.controls.addEventListener('end', () => this.setInteracting(false));

    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8f99, 1.6));
    const sun = new THREE.DirectionalLight(0xffffff, 1.4);
    sun.position.set(0.5, 1, 0.3);
    this.camera.add(sun); // la luz sigue a la cámara
    this.scene.add(this.camera);
    this.scene.add(this.root);

    this.matOpaque = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    this.matGlass = new THREE.MeshLambertMaterial({
      vertexColors: true, side: THREE.DoubleSide, transparent: true, depthWrite: false,
    });

    this.highlight = new THREE.Mesh(
      new THREE.BufferGeometry(),
      new THREE.MeshBasicMaterial({ color: 0xff8a00, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    );
    this.highlight.visible = false;
    this.highlight.frustumCulled = false;
    this.scene.add(this.highlight);

    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(container);
    this.renderer.domElement.addEventListener('pointerdown', this.onPointerDown);
    this.renderer.domElement.addEventListener('pointerup', this.onPointerUp);
    this.renderer.domElement.addEventListener('webglcontextlost', this.onContextLost);

    this.resize();
    this.loop();
  }

  // ---------- eventos ----------
  on<K extends keyof ViewerEventMap>(type: K, fn: Listener<ViewerEventMap[K]>): () => void {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type)!.add(fn);
    return () => this.off(type, fn);
  }
  off<K extends keyof ViewerEventMap>(type: K, fn: Listener<ViewerEventMap[K]>): void {
    this.listeners.get(type)?.delete(fn);
  }
  private emit<K extends keyof ViewerEventMap>(type: K, payload: ViewerEventMap[K]) {
    this.listeners.get(type)?.forEach((fn) => fn(payload));
  }

  // ---------- carga ----------
  async load(source: IfcSource): Promise<LoadStats> {
    this.cancel();
    this.clear();

    let blob: Blob;
    try {
      blob = await this.toBlob(source);
    } catch (e) {
      const err: ViewerError = { code: 'FETCH_FAILED', message: e instanceof Error ? e.message : String(e) };
      this.emit('error', err);
      throw err;
    }

    const worker = this.ensureWorker();
    return new Promise<LoadStats>((resolve, reject) => {
      const onMsg = (ev: MessageEvent<WorkerOut>) => {
        const m = ev.data;
        if (m.type === 'progress') {
          this.emit('progress', { phase: m.phase, ratio: m.ratio, triangles: m.triangles });
        } else if (m.type === 'chunk') {
          this.addChunk(m.chunk);
        } else if (m.type === 'done') {
          cleanup();
          this.emit('loaded', m.stats);
          if (m.stats.truncated) this.emit('truncated', m.stats);
          resolve(m.stats);
        } else if (m.type === 'error') {
          cleanup();
          const err: ViewerError = { code: m.code, message: m.message };
          this.emit('error', err);
          reject(err);
        } else if (m.type === 'properties') {
          this.pending.get(m.requestId)?.(m.data);
          this.pending.delete(m.requestId);
        }
      };
      const onCrash = (ev: ErrorEvent) => {
        cleanup();
        this.worker?.terminate();
        this.worker = null;
        const err: ViewerError = {
          code: 'WORKER_CRASHED',
          message: ev.message || 'El worker se cerró (probablemente por falta de memoria). Prueba tier "low" o un tope de triángulos menor.',
        };
        this.emit('error', err);
        reject(err);
      };
      const cleanup = () => {
        worker.removeEventListener('message', onMsg);
        worker.removeEventListener('error', onCrash);
      };
      worker.addEventListener('message', onMsg);
      worker.addEventListener('error', onCrash);

      const msg: WorkerIn = {
        type: 'load',
        blob,
        settings: {
          chunkVertices: this.budget.chunkVertices,
          maxTriangles: this.opts.maxTriangles ?? this.budget.maxTriangles,
          keepModelOpen: this.opts.properties ?? false,
          wasmPath: this.opts.wasmPath ?? DEFAULT_WASM_PATH,
        },
      };
      worker.postMessage(msg);
    });
  }

  cancel(): void {
    this.downloadAbort?.abort();
    this.downloadAbort = null;
    if (this.worker) {
      // terminate() libera de inmediato la memoria WASM del worker
      this.worker.terminate();
      this.worker = null;
    }
  }

  private ensureWorker(): Worker {
    if (this.worker) return this.worker;
    const url = this.opts.workerUrl ?? new URL('./ifc.worker.js', import.meta.url);
    this.worker = new Worker(url, { type: 'module' });
    return this.worker;
  }

  private async toBlob(source: IfcSource): Promise<Blob> {
    if (source instanceof Blob) return source; // File extiende Blob
    if (source instanceof ArrayBuffer) return new Blob([source]);
    if (source instanceof Uint8Array) return new Blob([source as BlobPart]);

    this.downloadAbort = new AbortController();
    const res = await fetch(source.toString(), { signal: this.downloadAbort.signal });
    if (!res.ok || !res.body) throw new Error(`No se pudo descargar el IFC (HTTP ${res.status}).`);
    const total = Number(res.headers.get('content-length')) || 0;
    const reader = res.body.getReader();
    const parts: BlobPart[] = [];
    let received = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      parts.push(value as BlobPart);
      received += value.byteLength;
      this.emit('progress', { phase: 'download', ratio: total ? received / total : 0, triangles: 0 });
    }
    return new Blob(parts);
  }

  // ---------- geometría ----------
  private addChunk(c: ChunkData): void {
    const geo = new THREE.BufferGeometry();
    const pos = new THREE.BufferAttribute(c.positions, 3);
    const nrm = new THREE.BufferAttribute(c.normals, 3, true);
    const col = new THREE.BufferAttribute(c.colors, 4, true);
    const idx = new THREE.BufferAttribute(c.indices, 1);
    geo.setAttribute('position', pos);
    geo.setAttribute('normal', nrm);
    geo.setAttribute('color', col);
    geo.setIndex(idx);

    const box = new THREE.Box3(
      new THREE.Vector3(c.bbox[0], c.bbox[1], c.bbox[2]),
      new THREE.Vector3(c.bbox[3], c.bbox[4], c.bbox[5]),
    );
    geo.boundingBox = box;
    geo.boundingSphere = box.getBoundingSphere(new THREE.Sphere());

    if (!this.pickingOn) {
      // Sin selección no hace falta la copia en CPU: se libera tras subir a la GPU.
      for (const a of [pos, nrm, col, idx]) {
        a.onUpload(function (this: THREE.BufferAttribute) { (this as any).array = new (this.array.constructor as any)(0); });
      }
    }

    const mesh = new THREE.Mesh(geo, c.transparent ? this.matGlass : this.matOpaque);
    mesh.matrixAutoUpdate = false;
    if (c.transparent) mesh.renderOrder = 1;
    this.root.add(mesh);
    this.chunks.push({ mesh, ranges: c.ranges });

    this.bounds.union(box);
    if (!this.fitted) {
      this.fitted = true;
      this.fitToModel();
    }
    this.requestRender();
  }

  clear(): void {
    for (const { mesh } of this.chunks) {
      this.root.remove(mesh);
      mesh.geometry.dispose();
    }
    this.chunks.length = 0;
    this.bounds.makeEmpty();
    this.fitted = false;
    this.highlight.visible = false;
    this.requestRender();
  }

  fitToModel(): void {
    if (this.bounds.isEmpty()) return;
    const sphere = this.bounds.getBoundingSphere(new THREE.Sphere());
    const dist = sphere.radius / Math.sin((this.camera.fov * Math.PI) / 360);
    const dir = new THREE.Vector3(1, 0.8, 1).normalize();
    this.controls.target.copy(sphere.center);
    this.camera.position.copy(sphere.center).addScaledVector(dir, dist * 1.05);
    this.camera.near = Math.max(sphere.radius / 1000, 0.01);
    this.camera.far = sphere.radius * 20;
    this.camera.updateProjectionMatrix();
    this.controls.update();
    this.requestRender();
  }

  // ---------- selección y propiedades ----------
  select(expressID: number | null): void {
    if (expressID === null) {
      this.highlight.visible = false;
      this.emit('select', null);
      this.requestRender();
      return;
    }
    for (const { mesh, ranges } of this.chunks) {
      for (let r = 0; r < ranges.length; r += 3) {
        if (ranges[r] !== expressID) continue;
        const start = ranges[r + 1]!, count = ranges[r + 2]!;
        const src = mesh.geometry;
        const sub = new THREE.BufferGeometry();
        sub.setAttribute('position', src.getAttribute('position'));
        sub.setIndex(Array.from((src.getIndex()!.array as Uint32Array).subarray(start, start + count)));
        this.highlight.geometry.dispose();
        this.highlight.geometry = sub;
        this.highlight.visible = true;
        this.emit('select', { expressID });
        this.requestRender();
        return;
      }
    }
  }

  getProperties(expressID: number): Promise<unknown> {
    if (!this.worker || !this.opts.properties) {
      return Promise.reject(new Error('Activa la opción { properties: true } antes de cargar el modelo.'));
    }
    const requestId = this.requestSeq++;
    return new Promise((resolve) => {
      this.pending.set(requestId, resolve);
      this.worker!.postMessage({ type: 'properties', requestId, expressID } satisfies WorkerIn);
    });
  }

  private pick(clientX: number, clientY: number): number | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    const hits = this.raycaster.intersectObjects(this.chunks.map((c) => c.mesh), false);
    const hit = hits.find((h) => h.faceIndex != null);
    if (!hit || hit.faceIndex == null) return null;
    const entry = this.chunks.find((c) => c.mesh === hit.object);
    if (!entry) return null;
    const indexPos = hit.faceIndex * 3;
    // búsqueda binaria en ranges [expressID, start, count]
    let lo = 0, hi = entry.ranges.length / 3 - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const start = entry.ranges[mid * 3 + 1]!, count = entry.ranges[mid * 3 + 2]!;
      if (indexPos < start) hi = mid - 1;
      else if (indexPos >= start + count) lo = mid + 1;
      else return entry.ranges[mid * 3]!;
    }
    return null;
  }

  private onPointerDown = (e: PointerEvent) => { this.pointerDown = { x: e.clientX, y: e.clientY }; };
  private onPointerUp = (e: PointerEvent) => {
    if (!this.pickingOn || !this.pointerDown) return;
    const moved = Math.hypot(e.clientX - this.pointerDown.x, e.clientY - this.pointerDown.y);
    this.pointerDown = null;
    if (moved > 5) return; // fue un arrastre, no un clic
    this.select(this.pick(e.clientX, e.clientY));
  };

  // ---------- render bajo demanda ----------
  private setInteracting(v: boolean) {
    window.clearTimeout(this.idleTimer);
    if (v) {
      this.interacting = true;
      this.applyPixelRatio();
    } else {
      // Resolución dinámica: baja mientras se mueve la cámara, restaura al quedar quieta.
      this.idleTimer = window.setTimeout(() => { this.interacting = false; this.applyPixelRatio(); this.requestRender(); }, 180);
    }
  }
  private applyPixelRatio() {
    const base = Math.min(window.devicePixelRatio || 1, this.budget.pixelRatioCap);
    this.renderer.setPixelRatio(this.interacting && this.tier !== 'high' ? Math.max(0.6, base * 0.6) : base);
    this.resize();
  }
  private resize() {
    const { clientWidth: w, clientHeight: h } = this.opts.container;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.requestRender();
  }
  private requestRender() { this.dirty = true; }
  private loop = () => {
    if (this.disposed) return;
    if (this.dirty) {
      this.dirty = false;
      this.renderer.render(this.scene, this.camera);
    }
    requestAnimationFrame(this.loop);
  };
  private onContextLost = (e: Event) => {
    e.preventDefault();
    this.emit('error', { code: 'UNKNOWN', message: 'Se perdió el contexto WebGL (memoria de GPU agotada). Recarga con tier "low".' });
  };

  screenshot(type: 'image/png' | 'image/jpeg' = 'image/png'): string {
    this.renderer.render(this.scene, this.camera);
    return this.renderer.domElement.toDataURL(type);
  }

  dispose(): void {
    this.disposed = true;
    this.cancel();
    this.clear();
    this.ro.disconnect();
    this.renderer.domElement.removeEventListener('pointerdown', this.onPointerDown);
    this.renderer.domElement.removeEventListener('pointerup', this.onPointerUp);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.onContextLost);
    this.controls.dispose();
    this.matOpaque.dispose();
    this.matGlass.dispose();
    this.highlight.geometry.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
