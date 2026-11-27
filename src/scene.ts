import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { coordsOf, SIZE, CENTER } from './rules';

export const PLAYER_COLORS = {
  1: { main: 0x22d3ee, emissive: 0x0e7490, label: 'X' },
  2: { main: 0xfb7185, emissive: 0x9f1239, label: 'O' },
} as const;

const HALF = (SIZE - 1) / 2; // 1
const CELL = 1.0;

function cellPos(i: number): THREE.Vector3 {
  const [x, y, z] = coordsOf(i);
  return new THREE.Vector3((x - HALF) * CELL, (y - HALF) * CELL, (z - HALF) * CELL);
}

interface TokenAnim {
  group: THREE.Group;
  born: number;
}

export class GameScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2();

  private boardGroup = new THREE.Group();
  private tokenGroup = new THREE.Group();
  private pickMeshes: THREE.Mesh[] = [];
  private tokens = new Map<number, THREE.Group>();
  private anims: TokenAnim[] = [];
  private winLine: THREE.Mesh | null = null;
  private ghost: THREE.Group | null = null;
  private ghostCell: number | null = null;
  private highlight: THREE.LineSegments | null = null;
  private highlightCell: number | null = null;
  private hovered: number | null = null;

  private idleTimer = 0;
  private interactive = true;

  onCellClick: ((cell: number) => void) | null = null;

  private downPos: { x: number; y: number; t: number } | null = null;
  private clock = new THREE.Clock();

  constructor(private canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.scene.background = new THREE.Color(0x07090f);
    this.scene.fog = new THREE.Fog(0x07090f, 16, 30);

    this.camera = new THREE.PerspectiveCamera(46, 1, 0.1, 100);
    this.camera.position.set(5.4, 4.6, 6.4);

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.enablePan = false;
    this.controls.minDistance = 4.2;
    this.controls.maxDistance = 14;
    this.controls.autoRotate = true;
    this.controls.autoRotateSpeed = 0.9;
    this.controls.addEventListener('start', () => {
      this.controls.autoRotate = false;
      this.idleTimer = 0;
    });

    this.buildLights();
    this.buildStars();
    this.buildGrid();
    this.buildHighlight();

    canvas.addEventListener('pointerdown', this.handleDown);
    canvas.addEventListener('pointerup', this.handleUp);
    canvas.addEventListener('pointermove', this.handleMove);
    canvas.addEventListener('pointerleave', this.handleLeave);
    window.addEventListener('resize', this.handleResize);

    this.handleResize();
    this.animate();
  }

  private buildLights() {
    this.scene.add(new THREE.AmbientLight(0xaabbdd, 1.15));
    const key = new THREE.DirectionalLight(0xffffff, 2.6);
    key.position.set(6, 9, 5);
    this.scene.add(key);
    const rim = new THREE.PointLight(0x8b5cf6, 60, 40);
    rim.position.set(-7, -4, -6);
    this.scene.add(rim);
    const fill = new THREE.PointLight(0x22d3ee, 40, 30);
    fill.position.set(7, -3, 6);
    this.scene.add(fill);
  }

  private buildStars() {
    const count = 420;
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const r = 18 + Math.random() * 22;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      pos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      pos[i * 3 + 1] = r * Math.cos(phi);
      pos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xa8c4ff,
      size: 0.09,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.8,
      depthWrite: false,
    });
    this.scene.add(new THREE.Points(geo, mat));
  }

  private buildGrid() {
    const cellSize = CELL * 0.94;
    for (let x = 0; x < SIZE; x++)
      for (let y = 0; y < SIZE; y++)
        for (let z = 0; z < SIZE; z++) {
          const i = x * 9 + y * 3 + z;
          const [cx, cy, cz] = coordsOf(i);
          const pos = cellPos(i);
          void cx; void cy; void cz;

          const edges = new THREE.LineSegments(
            new THREE.EdgesGeometry(new THREE.BoxGeometry(cellSize, cellSize, cellSize)),
            new THREE.LineBasicMaterial({ color: 0x7d8faf, transparent: true, opacity: 0.62 })
          );
          edges.position.copy(pos);
          this.boardGroup.add(edges);

          const pick = new THREE.Mesh(
            new THREE.BoxGeometry(CELL * 0.98, CELL * 0.98, CELL * 0.98),
            new THREE.MeshBasicMaterial({ visible: false })
          );
          pick.position.copy(pos);
          pick.userData.cell = i;
          this.pickMeshes.push(pick);
          this.boardGroup.add(pick);
        }

    // bright outer frame
    const frame = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(3.02, 3.02, 3.02)),
      new THREE.LineBasicMaterial({ color: 0x93e6ff, transparent: true, opacity: 1 })
    );
    this.boardGroup.add(frame);

    // translucent inner shell
    const shell = new THREE.Mesh(
      new THREE.BoxGeometry(2.98, 2.98, 2.98),
      new THREE.MeshBasicMaterial({
        color: 0x101a2e,
        transparent: true,
        opacity: 0.55,
        side: THREE.BackSide,
        depthWrite: false,
      })
    );
    this.boardGroup.add(shell);

    this.scene.add(this.boardGroup);
    this.scene.add(this.tokenGroup);
  }

  private buildHighlight() {
    const geo = new THREE.EdgesGeometry(new THREE.BoxGeometry(CELL * 0.99, CELL * 0.99, CELL * 0.99));
    this.highlight = new THREE.LineSegments(
      geo,
      new THREE.LineBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.95 })
    );
    this.highlight.visible = false;
    this.tokenGroup.add(this.highlight);
  }

  setHighlight(cell: number | null) {
    if (cell === this.highlightCell) return;
    this.highlightCell = cell;
    if (!this.highlight) return;
    if (cell === null) {
      this.highlight.visible = false;
      return;
    }
    // show the yellow outline around the cell being considered
    this.highlight.position.copy(cellPos(cell));
    this.highlight.visible = true;
  }

  private makeToken(player: 1 | 2): THREE.Group {
    const c = PLAYER_COLORS[player];
    const group = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({
      color: c.main,
      emissive: c.emissive,
      emissiveIntensity: 1.6,
      roughness: 0.32,
      metalness: 0.25,
    });
    if (player === 1) {
      const barGeo = new THREE.BoxGeometry(0.62, 0.17, 0.14);
      const a = new THREE.Mesh(barGeo, mat);
      a.rotation.z = Math.PI / 4;
      const b = new THREE.Mesh(barGeo, mat);
      b.rotation.z = -Math.PI / 4;
      group.add(a, b);
      group.rotation.x = -0.5;
      group.rotation.y = 0.0;
      const base = new THREE.Mesh(
        new THREE.CylinderGeometry(0.24, 0.3, 0.06, 24),
        mat
      );
      base.position.y = -0.34;
      group.add(base);
    } else {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.085, 14, 36), mat);
      ring.rotation.x = Math.PI / 2;
      group.add(ring);
      const base = new THREE.Mesh(
        new THREE.CylinderGeometry(0.3, 0.34, 0.06, 24),
        mat
      );
      base.position.y = -0.34;
      group.add(base);
    }
    return group;
  }

  private spawnToken(cell: number, player: 1 | 2) {
    const token = this.makeToken(player);
    token.position.copy(cellPos(cell));
    token.scale.setScalar(0.01);
    this.tokenGroup.add(token);
    this.tokens.set(cell, token);
    this.anims.push({ group: token, born: this.clock.elapsedTime });
  }

  placeToken(cell: number, player: 1 | 2) {
    if (this.tokens.has(cell)) return;
    this.spawnToken(cell, player);
  }

  removeToken(cell: number) {
    const token = this.tokens.get(cell);
    if (token) {
      this.tokenGroup.remove(token);
      this.tokens.delete(cell);
    }
  }

  clearTokens() {
    for (const token of this.tokens.values()) this.tokenGroup.remove(token);
    this.tokens.clear();
    this.anims = [];
    this.clearWinLine();
  }

  setGhost(cell: number | null, player: 1 | 2) {
    if (cell === this.ghostCell) return;
    this.ghostCell = cell;
    if (this.ghost) {
      this.tokenGroup.remove(this.ghost);
      this.ghost = null;
    }
    if (cell === null) return;
    const ghost = this.makeToken(player);
    ghost.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        const m = obj.material as THREE.MeshStandardMaterial;
        obj.material = m.clone();
        obj.material.transparent = true;
        obj.material.opacity = 0.32;
        obj.material.emissiveIntensity = 0.7;
        obj.material.depthWrite = false;
      }
    });
    ghost.position.copy(cellPos(cell));
    ghost.scale.setScalar(0.9);
    this.ghost = ghost;
    this.tokenGroup.add(ghost);
  }

  showWinLine(line: number[], player: 1 | 2) {
    this.clearWinLine();
    const a = cellPos(line[0]);
    const c = cellPos(line[2]);
    const dir = new THREE.Vector3().subVectors(c, a);
    const len = dir.length();
    const mid = new THREE.Vector3().addVectors(a, c).multiplyScalar(0.5);
    const color = PLAYER_COLORS[player].main;
    const geo = new THREE.CylinderGeometry(0.07, 0.07, len + 0.7, 12, 1, true);
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(mid);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
    this.scene.add(mesh);
    this.winLine = mesh;

    // pulse winning tokens
    for (const c of line) {
      const token = this.tokens.get(c);
      if (token) this.anims.push({ group: token, born: this.clock.elapsedTime });
    }
  }

  clearWinLine() {
    if (this.winLine) {
      this.scene.remove(this.winLine);
      this.winLine.geometry.dispose();
      (this.winLine.material as THREE.Material).dispose();
      this.winLine = null;
    }
  }

  setInteractive(on: boolean) {
    this.interactive = on;
    if (!on) {
      this.setGhost(null, 1);
      this.setHighlight(null);
    }
  }

  private handleResize = () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // widen the view in portrait so the whole cube fits
    const portrait = this.camera.aspect < 1;
    const fov = portrait ? Math.min(68, 42 / this.camera.aspect) : 45;
    if (this.camera.fov !== fov) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
    this.camera.updateProjectionMatrix();
  };

  private pick(clientX: number, clientY: number): number | null {
    const rect = this.canvas.getBoundingClientRect();
    this.pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObjects(this.pickMeshes, false);
    return hits.length > 0 ? (hits[0].object.userData.cell as number) : null;
  }

  private handleDown = (e: PointerEvent) => {
    this.downPos = { x: e.clientX, y: e.clientY, t: performance.now() };
  };

  private handleUp = (e: PointerEvent) => {
    if (!this.downPos) return;
    const dx = e.clientX - this.downPos.x;
    const dy = e.clientY - this.downPos.y;
    const dt = performance.now() - this.downPos.t;
    this.downPos = null;
    if (Math.hypot(dx, dy) < 10 && dt < 500) {
      if (!this.interactive) return;
      const cell = this.pick(e.clientX, e.clientY);
      if (cell !== null && this.onCellClick) this.onCellClick(cell);
    }
  };

  private handleMove = (e: PointerEvent) => {
    if (!this.interactive) return;
    const cell = this.pick(e.clientX, e.clientY);
    if (cell !== this.hovered) {
      this.hovered = cell;
      this.canvas.style.cursor =
        cell === null ? 'grab' : cell === CENTER ? 'not-allowed' : 'pointer';
    }
    // ghost handled by caller via setGhost using hovered cell
    this.onHoverChange?.(cell);
  };

  onHoverChange: ((cell: number | null) => void) | null = null;

  private handleLeave = () => {
    this.hovered = null;
    this.onHoverChange?.(null);
  };

  private animate = () => {
    requestAnimationFrame(this.animate);
    const dt = this.clock.getDelta();
    const t = this.clock.elapsedTime;

    // idle auto-rotate resume
    this.idleTimer += dt;
    if (this.idleTimer > 5) this.controls.autoRotate = true;

    // token spawn animations
    for (let i = this.anims.length - 1; i >= 0; i--) {
      const a = this.anims[i];
      const age = t - a.born;
      const dur = 0.42;
      if (age >= dur) {
        a.group.scale.setScalar(1);
        if (a.group === this.ghost) a.group.scale.setScalar(0.9);
        this.anims.splice(i, 1);
        continue;
      }
      const p = age / dur;
      const eased = 1 + 2.2 * Math.pow(p - 1, 3) + 1.2 * Math.pow(p - 1, 2); // overshoot
      a.group.scale.setScalar(Math.max(0.01, eased));
    }

    // selection highlight pulse
    if (this.highlight && this.highlight.visible) {
      (this.highlight.material as THREE.LineBasicMaterial).opacity =
        0.7 + Math.sin(t * 7) * 0.3;
    }

    // ghost pulse
    if (this.ghost) {
      this.ghost.scale.setScalar(0.85 + Math.sin(t * 5) * 0.06);
      this.ghost.rotation.y += dt * 0.6;
    }

    // winning line shimmer
    if (this.winLine) {
      const m = this.winLine.material as THREE.MeshBasicMaterial;
      m.opacity = 0.55 + Math.sin(t * 6) * 0.35;
      this.winLine.scale.x = 1 + Math.sin(t * 6) * 0.18;
      this.winLine.scale.z = 1 + Math.sin(t * 6 + 1) * 0.18;
    }

    // gentle board bob
    this.boardGroup.rotation.y = Math.sin(t * 0.22) * 0.0; // kept static; orbit provides motion
    this.boardGroup.position.y = Math.sin(t * 0.9) * 0.05;
    this.tokenGroup.position.y = this.boardGroup.position.y;

    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  };

  dispose() {
    this.renderer.dispose();
    window.removeEventListener('resize', this.handleResize);
  }
}
