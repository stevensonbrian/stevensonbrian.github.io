import * as THREE from 'three';
import { rbox } from './geom';
import { pocketZ, shellRearZ, POCKET, SAFETY_CARD } from './seats';

/**
 * Things tucked in the literature pocket of the seat in front (9A): a
 * passport with the boarding pass slipped inside it, and a notebook. The
 * safety card already lives in every pocket; on 9A it gets a hitbox too.
 * Each item opens a card with part of the portfolio (see ui/itemCards.ts).
 */

export type PocketItemId = 'passport' | 'ticket' | 'notebook' | 'safetyCard';

function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

const GOLD = '#c8a75e';

function passportCover() {
  return canvasTex(176, 250, (g) => {
    g.fillStyle = '#262f8f'; g.fillRect(0, 0, 176, 250);
    // subtle leather grain
    for (let i = 0; i < 1400; i++) { g.fillStyle = `rgba(255,255,255,${Math.random() * 0.03})`; g.fillRect(Math.random() * 176, Math.random() * 250, 2, 2); }
    g.fillStyle = GOLD; g.strokeStyle = GOLD;
    g.textAlign = 'center';
    g.font = 'bold 19px Georgia, serif';
    g.fillText('PASSPORT', 88, 52);
    // generic emblem: a globe with meridians (no national arms)
    g.lineWidth = 3;
    g.beginPath(); g.arc(88, 128, 34, 0, Math.PI * 2); g.stroke();
    g.lineWidth = 2;
    g.beginPath(); g.ellipse(88, 128, 15, 34, 0, 0, Math.PI * 2); g.stroke();
    g.beginPath(); g.moveTo(54, 128); g.lineTo(122, 128); g.stroke();
    g.beginPath(); g.moveTo(60, 110); g.lineTo(116, 110); g.moveTo(60, 146); g.lineTo(116, 146); g.stroke();
    // e-passport chip symbol
    g.lineWidth = 2;
    g.strokeRect(76, 204, 24, 16);
    g.beginPath(); g.arc(88, 212, 4, 0, Math.PI * 2); g.stroke();
  });
}

function boardingPass() {
  return canvasTex(166, 406, (g) => {
    g.fillStyle = '#f4f1ea'; g.fillRect(0, 0, 166, 406);
    g.fillStyle = '#3540c4'; g.fillRect(0, 0, 166, 40);
    g.fillStyle = '#f4f1ea'; g.font = 'bold 15px system-ui, sans-serif'; g.textAlign = 'center';
    g.fillText('BOARDING PASS', 83, 26);
    g.fillStyle = '#1c1c1f';
    g.font = 'bold 30px system-ui, sans-serif';
    g.fillText('LAX', 46, 82); g.fillText('MNL', 122, 82);
    g.font = '18px system-ui, sans-serif'; g.fillText('→', 84, 80);
    g.font = '11px system-ui, sans-serif'; g.fillStyle = '#56565c';
    g.fillText('SEAT', 46, 108); g.fillText('ROW', 122, 108);
    g.fillStyle = '#1c1c1f'; g.font = 'bold 22px system-ui, sans-serif';
    g.fillText('10A', 46, 132); g.fillText('10', 122, 132);
    // perforation and barcode
    g.fillStyle = '#9c988f';
    for (let x = 6; x < 166; x += 8) g.fillRect(x, 160, 4, 2);
    g.fillStyle = '#1c1c1f';
    let x = 18;
    for (let i = 0; i < 46; i++) { const w = 1 + ((i * 7) % 3); g.fillRect(x, 190, w, 70); x += w + 1 + ((i * 5) % 2); if (x > 148) break; }
    g.fillStyle = '#c9c4ba'; g.fillRect(14, 290, 138, 2); g.fillRect(14, 320, 100, 2); g.fillRect(14, 350, 120, 2);
  });
}

function notebookCover() {
  return canvasTex(200, 280, (g) => {
    g.fillStyle = '#2b3a33'; g.fillRect(0, 0, 200, 280);
    for (let i = 0; i < 1800; i++) { g.fillStyle = `rgba(0,0,0,${Math.random() * 0.08})`; g.fillRect(Math.random() * 200, Math.random() * 280, 2, 2); }
    // label
    g.fillStyle = '#e9e3d4'; g.fillRect(40, 54, 120, 44);
    g.fillStyle = '#2b2b2b'; g.font = 'bold 18px Georgia, serif'; g.textAlign = 'center';
    g.fillText('NOTES', 100, 83);
    // elastic band
    g.fillStyle = '#121615'; g.fillRect(168, 0, 10, 280);
  });
}

export interface PocketItems {
  group: THREE.Group;
  meshes: Map<PocketItemId, THREE.Object3D>;
}

/** Builds the items in seat-local coordinates; apply the seat frame of 9A to `group`. */
export function buildPocketItems(): PocketItems {
  const group = new THREE.Group();
  group.name = 'pocketItems';
  const meshes = new Map<PocketItemId, THREE.Object3D>();
  // the pocket's rear face leans aft with height: match its slope
  const slope = Math.atan2(shellRearZ(0.66) - shellRearZ(0.5), 0.16);
  /** `back` = gap between the shell rear face and the item's back surface */
  const place = (o: THREE.Object3D, x: number, yc: number, back: number, thick: number, roll = 0) => {
    o.position.set(x, yc, pocketZ(x, yc) + back + thick / 2);
    o.rotation.set(slope, 0, roll);
  };

  // ---- notebook (A5, hard cover), the tallest thing in the pocket, mid-pocket
  {
    const w = 0.148, h = 0.21, t = 0.013;
    const page = new THREE.MeshStandardMaterial({ color: '#d9d2c1', roughness: 0.95 });
    const coverTex = notebookCover();
    const cover = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.75, map: coverTex });
    const back = new THREE.MeshStandardMaterial({ color: '#2b3a33', roughness: 0.8 });
    // box faces: +x, -x, +y, -y, +z (toward us), -z
    const nb = new THREE.Mesh(new THREE.BoxGeometry(w, h, t), [page, back, page, page, cover, back]);
    place(nb, -0.01, POCKET.y1 + 0.1 - h / 2, 0.007, t, -0.04);
    nb.castShadow = true; nb.receiveShadow = true;
    nb.name = 'item:notebook';
    group.add(nb);
    meshes.set('notebook', nb);
  }

  // ---- passport, with the boarding pass slipped inside and standing proud of it
  {
    const w = 0.088, h = 0.125, t = 0.006;
    const pp = new THREE.Group();
    const coverMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.6, map: passportCover() });
    const dark = new THREE.MeshStandardMaterial({ color: '#262f8f', roughness: 0.65 });
    const pages = new THREE.MeshStandardMaterial({ color: '#e3ddcf', roughness: 0.9 });
    const book = new THREE.Mesh(new THREE.BoxGeometry(w, h, t), [pages, dark, pages, pages, coverMat, dark]);
    book.castShadow = true; book.receiveShadow = true;
    pp.add(book);
    place(pp, -0.128, POCKET.y1 + 0.045 - h / 2, 0.012, t, -0.07);
    pp.name = 'item:passport';
    group.add(pp);
    meshes.set('passport', pp);

    // boarding pass: thin card, rising out of the passport's top edge
    const bw = 0.083, bh = 0.203;
    const passMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.85, map: boardingPass(), side: THREE.DoubleSide });
    const bp = new THREE.Mesh(new THREE.PlaneGeometry(bw, bh), passMat);
    bp.position.set(-0.004, h / 2 + 0.095 - bh / 2, -0.0005);
    bp.rotation.z = 0.16; // leans toward the window
    bp.castShadow = true; bp.receiveShadow = true;
    bp.name = 'item:ticket';
    pp.add(bp);
    meshes.set('ticket', bp);
  }

  // ---- the safety card's place (the card itself is part of the batched seat)
  {
    const anchor = new THREE.Object3D();
    place(anchor, SAFETY_CARD.x, SAFETY_CARD.y, SAFETY_CARD.z, 0, 0.02);
    anchor.name = 'item:safetyCard';
    group.add(anchor);
    meshes.set('safetyCard', anchor);
  }
  void rbox;
  return { group, meshes };
}
