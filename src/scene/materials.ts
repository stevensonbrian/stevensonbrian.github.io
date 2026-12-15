import * as THREE from 'three';
import { tex } from './textures';

/**
 * Material library. Colours are authored in sRGB and chosen as tonal ramps
 * that survive the palette quantisation in the pixel pipeline.
 */
export type MatLib = Record<string, THREE.MeshStandardMaterial>;

function std(p: THREE.MeshStandardMaterialParameters & { repeat?: number }) {
  const { repeat, ...rest } = p;
  const m = new THREE.MeshStandardMaterial(rest);
  if (repeat && m.map) { m.map = m.map.clone(); m.map.repeat.set(repeat, repeat); m.map.needsUpdate = true; }
  if (repeat && m.bumpMap) { m.bumpMap = m.bumpMap.clone(); m.bumpMap.repeat.set(repeat, repeat); m.bumpMap.needsUpdate = true; }
  return m;
}

export function createMaterials(): MatLib {
  const L: MatLib = {
    // Upholstery: midnight navy leather, charcoal headrests
    leather: std({ color: '#262d40', roughness: 0.62, map: tex.leatherAlbedo(), bumpMap: tex.leatherBump(), bumpScale: 0.12, repeat: 3 }),
    leatherDark: std({ color: '#25262b', roughness: 0.6, map: tex.leatherAlbedo(), bumpMap: tex.leatherBump(), bumpScale: 0.12, repeat: 3 }),
    stitch: std({ color: '#4f4c47', roughness: 0.8 }),
    // Molded seat shells and consoles
    shell: std({ color: '#2b2e35', roughness: 0.48, map: tex.plasticGrain(), repeat: 6 }),
    shellLight: std({ color: '#5d5d5f', roughness: 0.5, map: tex.plasticGrain(), repeat: 6 }),
    console: std({ color: '#2a2b30', roughness: 0.5, map: tex.plasticGrain(), repeat: 8 }),
    champagne: std({ color: '#b9ac93', roughness: 0.32, metalness: 0.85, map: tex.brushed(), repeat: 4 }),
    drink: std({ color: '#d9d5cc', roughness: 0.4 }),
    frame: std({ color: '#8d9096', roughness: 0.38, metalness: 0.8, map: tex.brushed(), repeat: 6 }),
    frameDark: std({ color: '#3a3c42', roughness: 0.45, metalness: 0.5 }),
    track: std({ color: '#6c6f75', roughness: 0.35, metalness: 0.85 }),
    carpet: std({ color: '#ffffff', roughness: 0.95, map: tex.carpet(), repeat: 1 }),
    // Cabin architecture (warm off-white composites)
    lining: std({ color: '#cbc4b8', roughness: 0.72, map: tex.liningAlbedo(), repeat: 2, side: THREE.DoubleSide }),
    liningShade: std({ color: '#cbc3b5', roughness: 0.68, side: THREE.DoubleSide }),
    windowTrim: std({ color: '#bfb8ab', roughness: 0.5, side: THREE.DoubleSide }),
    seal: std({ color: '#141518', roughness: 0.85, side: THREE.DoubleSide }),
    dado: std({ color: '#9f988c', roughness: 0.75, map: tex.liningAlbedo(), repeat: 3, side: THREE.DoubleSide }),
    grille: std({ color: '#1c1d21', roughness: 0.9 }),
    bin: std({ color: '#ddd7cb', roughness: 0.6, map: tex.liningAlbedo(), repeat: 2, side: THREE.DoubleSide }),
    binSeam: std({ color: '#3b3a38', roughness: 0.8 }),
    latch: std({ color: '#8f8a82', roughness: 0.35, metalness: 0.6 }),
    ceiling: std({ color: '#d3cdc2', roughness: 0.8, map: tex.liningAlbedo(), repeat: 2, side: THREE.DoubleSide }),
    psu: std({ color: '#c6c0b5', roughness: 0.6, side: THREE.DoubleSide }),
    psuDark: std({ color: '#2d2e33', roughness: 0.5 }),
    lensOff: std({ color: '#9c968b', roughness: 0.5, emissive: new THREE.Color('#000000') }),
    partition: std({ color: '#c9c2b6', roughness: 0.7, map: tex.liningAlbedo(), repeat: 2, side: THREE.DoubleSide }),
    curtain: std({ color: '#212a42', roughness: 0.95, map: tex.fabric(), repeat: 4, side: THREE.DoubleSide }),
    // Seatback IFE and soft goods
    bezel: std({ color: '#0b0c0f', roughness: 0.18, metalness: 0.1 }),
    pocket: std({ color: '#1e2230', roughness: 0.92, map: tex.fabric(), repeat: 3 }),
    card: std({ color: '#6f6c67', roughness: 0.85, map: tex.safetyCard() }),
    blanket: std({ color: '#2b3552', roughness: 0.95, map: tex.fabric(), repeat: 5, side: THREE.DoubleSide }),
    blanketAlt: std({ color: '#3a3f4f', roughness: 0.95, map: tex.fabric(), repeat: 5, side: THREE.DoubleSide }),
    pillow: std({ color: '#c9c4ba', roughness: 0.92, map: tex.fabric(), repeat: 2 }),
    // Workspace
    trayTop: std({ color: '#8f8a83', roughness: 0.8, map: tex.trayTop(), repeat: 1 }),
    trayEdge: std({ color: '#9e9a92', roughness: 0.55 }),
    laptopAlu: std({ color: '#c3c5c9', roughness: 0.34, metalness: 0.8, map: tex.brushed(), repeat: 2 }),
    laptopDark: std({ color: '#17181b', roughness: 0.4, metalness: 0.2 }),
    keys: std({ color: '#111215', roughness: 0.85 }),
    trackpad: std({ color: '#b4b6ba', roughness: 0.22, metalness: 0.7 }),
    earbud: std({ color: '#f2f0ea', roughness: 0.28 }),
    black: std({ color: '#050506', roughness: 0.6 }),
  };
  for (const [k, m] of Object.entries(L)) m.name = k;
  return L;
}
