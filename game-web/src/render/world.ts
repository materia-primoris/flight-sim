// Three.js scene: dark sky, grid "ground", a runway, and a first-person camera
// driven by the simulation state.
//
// Coordinate mapping (see sim/types.ts): sim (x, y, z) -> three (x, y, -z).
// Sim "north" (+z) therefore points into the screen, which is Three.js's
// default camera direction (-z).

import * as THREE from 'three';
import { DEFAULT_CONFIG, type FlightConfig, type FlightState } from '../sim';

const EYE_HEIGHT = 2; // metres above the wheels
const SKY = 0x0a1a2f;

export class World {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  // Grids and ground follow the plane (snapped to the cell size) so the world
  // looks endless without building an endless mesh.
  private coarseGrid: THREE.GridHelper;
  private fineGrid: THREE.GridHelper;
  private ground: THREE.Mesh;

  constructor(canvas: HTMLCanvasElement, private cfg: FlightConfig = DEFAULT_CONFIG) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

    this.scene.background = new THREE.Color(SKY);
    // Fog fades distant grid lines into the sky and hides the grid edge.
    this.scene.fog = new THREE.Fog(SKY, 600, 4500);

    this.camera = new THREE.PerspectiveCamera(70, 1, 0.5, 8000);
    // YXZ = heading first, then pitch, then roll: how aircraft angles compose.
    this.camera.rotation.order = 'YXZ';

    // Dark ground plane so the grid lines stand out against it.
    this.ground = new THREE.Mesh(
      new THREE.PlaneGeometry(20000, 20000).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0x06180d }),
    );
    this.ground.position.y = -0.05;
    this.scene.add(this.ground);

    // 100 m cells out to 4 km, plus a dim 10 m grid near the plane so there is
    // a sense of speed close to the ground.
    this.coarseGrid = new THREE.GridHelper(8000, 80, 0x2fdc6b, 0x1f9a4a);
    this.fineGrid = new THREE.GridHelper(800, 80, 0x1f9a4a, 0x1f9a4a);
    const fineMat = this.fineGrid.material as THREE.LineBasicMaterial;
    fineMat.transparent = true;
    fineMat.opacity = 0.3;
    this.scene.add(this.coarseGrid, this.fineGrid);

    this.addRunway();
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  /** Runway surface, edge lines, centreline dashes and threshold bars. */
  private addRunway(): void {
    const { length, halfWidth } = this.cfg.runway;

    // Asphalt. polygonOffset pulls it toward the camera so it never z-fights
    // with the grid lines underneath.
    const asphalt = new THREE.Mesh(
      new THREE.PlaneGeometry(halfWidth * 2, length).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({
        color: 0x2a2a2e, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
      }),
    );
    asphalt.position.set(0, 0, -length / 2); // sim z 0..length -> three z 0..-length
    this.scene.add(asphalt);

    // All white markings are built as flat quads in one geometry.
    const verts: number[] = [];
    // rect(): flat quad from sim z0..z1, centred at x, given width, slightly above asphalt.
    const rect = (x: number, z0: number, z1: number, w: number) => {
      const xl = x - w / 2, xr = x + w / 2, y = 0.03;
      verts.push(xl, y, -z0, xr, y, -z0, xr, y, -z1, xl, y, -z0, xr, y, -z1, xl, y, -z1);
    };
    rect(-halfWidth + 0.5, 0, length, 0.5); // left edge line
    rect(halfWidth - 0.5, 0, length, 0.5); // right edge line
    for (let z = 20; z < length - 40; z += 40) rect(0, z, z + 20, 0.8); // centreline dashes
    for (let i = -4; i <= 4; i++) { // threshold bars at both ends
      if (i === 0) continue;
      rect(i * 3.5, 4, 24, 1.2);
      rect(i * 3.5, length - 24, length - 4, 1.2);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    const marks = new THREE.Mesh(
      geo,
      new THREE.MeshBasicMaterial({
        color: 0xe8e8e8, side: THREE.DoubleSide,
        polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      }),
    );
    this.scene.add(marks);
  }

  /** Move the camera and the "infinite" ground to match the sim state. */
  update(s: FlightState): void {
    this.camera.position.set(s.x, s.y + EYE_HEIGHT, -s.z);
    // Right turn (yaw up) = clockwise from above = negative Three rotation.y.
    // Nose up = positive rotation.x. Right wing down = negative rotation.z.
    this.camera.rotation.set(s.pitch, -s.yaw, -s.roll, 'YXZ');

    const snap = (v: number, cell: number) => Math.round(v / cell) * cell;
    this.coarseGrid.position.set(snap(s.x, 100), 0, snap(-s.z, 100));
    this.fineGrid.position.set(snap(s.x, 10), 0.01, snap(-s.z, 10));
    this.ground.position.x = s.x;
    this.ground.position.z = -s.z;
  }

  render(): void {
    this.renderer.render(this.scene, this.camera);
  }

  private resize(): void {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }
}
