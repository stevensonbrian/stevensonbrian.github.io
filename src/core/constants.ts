/**
 * Physical layout of the modelled cabin section, in metres.
 *
 * Axes: +Y up (floor at y = 0), -Z is the direction of flight, -X is the
 * aircraft's left (port) side. The cabin centreline is x = 0.
 *
 * Reference: Boeing 787-9, premium-economy cabin, 2-3-2 layout,
 * ~38 in (0.965 m) pitch, ~19 in (0.48 m) between armrests.
 */

export const PITCH = 0.965; // 38 in seat pitch

/** Row reference plane = where the seat cushion meets the seatback (z). */
export const ROWS: { label: number; z: number }[] = [
  { label: 8, z: -2 * PITCH },
  { label: 9, z: -1 * PITCH },
  { label: 10, z: 0 }, // the visitor's row
  { label: 11, z: 1 * PITCH },
  { label: 12, z: 2 * PITCH },
];

/** Bulkheads (class dividers) closing the modelled section. */
export const FRONT_BULKHEAD_Z = -2 * PITCH - 1.06;
export const REAR_BULKHEAD_Z = 2 * PITCH + 0.98;

/** Fuselage interior lining: arc centred at (0, LINING_YC) with radius LINING_R. */
export const LINING_YC = 1.1;
export const LINING_R = 2.74;
export const DADO_X = 2.56; // vertical lower sidewall (|x|)
export const DADO_TOP = 0.3;
export const SIDEWALL_BOTTOM = 0.42;
export const SIDEWALL_TOP = 1.68; // meets the underside of the outboard bins

/** 787 window: ~0.27 m x 0.47 m transparency. Frame pitch assumed 0.61 m (24 in). */
export const WINDOW_PITCH = 0.61;
export const WINDOW_CY = 1.12;
export const WINDOW_Z0 = -0.43; // the window just ahead of seat 10A
export const WINDOW_ZS: number[] = (() => {
  const zs: number[] = [];
  for (let k = -6; k <= 6; k++) {
    const z = WINDOW_Z0 + k * WINDOW_PITCH;
    if (z - 0.2 > FRONT_BULKHEAD_Z && z + 0.2 < REAR_BULKHEAD_Z) zs.push(z);
  }
  return zs;
})();

/** Seat block geometry (x of each seat centre). */
export const SEAT_W = 0.48; // between armrests
export const CUSHION_W = 0.46;
export const ARM_W = 0.06; // outer armrest
export const CONSOLE_W = 0.13; // centre console between paired seats

/** Left pair: window armrest | A | console | B | aisle armrest */
export const LEFT_PAIR = (() => {
  const wallArmL = -2.66;
  const aL = wallArmL + ARM_W; // -2.60
  const a = aL + SEAT_W / 2; // -2.36
  const consoleX = aL + SEAT_W + CONSOLE_W / 2; // -2.055
  const b = aL + SEAT_W + CONSOLE_W + SEAT_W / 2; // -1.75
  const aisleArm = aL + 2 * SEAT_W + CONSOLE_W + ARM_W / 2; // -1.48
  return { wallArm: wallArmL + ARM_W / 2, a, consoleX, b, aisleArm };
})();

/** Centre triple: aisle arm | D | console | E | console | F | aisle arm */
export const CENTER_TRIPLE = (() => {
  const e = 0;
  const d = -(SEAT_W + CONSOLE_W);
  const f = SEAT_W + CONSOLE_W;
  return {
    d, e, f,
    consoles: [-(SEAT_W / 2 + CONSOLE_W / 2), SEAT_W / 2 + CONSOLE_W / 2],
    arms: [d - SEAT_W / 2 - ARM_W / 2, f + SEAT_W / 2 + ARM_W / 2],
  };
})();

/** Heights */
export const CUSHION_TOP = 0.45;
export const ARMREST_TOP = 0.655;
export const TRAY_TOP = 0.676;

/** The visitor's seated eye (neck pivot derived in CameraRig). */
export const EYE = { x: LEFT_PAIR.a - 0.03, y: 1.185, z: 0.02 };

/** Overhead */
export const BIN_BOTTOM = 1.68;
/** The sidewall curves into the bin underside through a cove that starts just above the windows. */
export const COVE_LIP_Y = 1.47;
/** Outboard edge of the flat PSU strip, where the cove meets it. */
export const PSU_OUTBOARD_X = -2.42;
export const BIN_INNER_X = 1.42; // |x| of outboard bin door bottom edge
export const CENTER_BIN_BOTTOM = 1.9;
export const CENTER_BIN_HALF = 0.9;
export const CEIL_EDGE_Y = 2.2;
export const CEIL_APEX_Y = 2.58;

/** Exterior */
export const CRUISE_ALT = 11000; // m (~36 000 ft)
export const GROUND_SPEED = 252; // m/s (~490 kt)
