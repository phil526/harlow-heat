// Stage 1 layout: Kessler Avenue. Coordinates are world pixels (background image pixels × room.scale).
// sk: a floor that slopes up to the left (y0/y1 hold at x1 and shift by sk per pixel to the left), e.g. a curved balcony seen at an angle
export interface Rect { x0: number; y0: number; x1: number; y1: number; ladder?: boolean; sx?: [number, number]; sk?: number; step?: [number, number] }
export interface Spawn { type: string; x: number; y: number; delay?: number; enter?: 'left' | 'right' | 'drop' | 'door' | 'here'; v?: number; roof?: boolean }
export interface Wave { trigger: Rect; cam?: [number, number]; spawns: Spawn[]; say?: string; boss?: boolean; side?: 'left' | 'right' }
export interface Exit { r: Rect; to: string; spawn: [number, number]; spawnDX?: number; mode: 'walk' | 'up' | 'down'; label?: string; arrow?: 'up' | 'down' | 'left' | 'right'; mark?: [number, number]; always?: boolean; afterWave?: number; hidden?: boolean; face?: number; sound?: string; fall?: boolean }
// step-by-step route up a tall room: when the next goal is higher up, the hint points at the next flight of stairs / ladder
// for whichever level you are on. ladder = you are on stairs or a ladder; stair = draw glowing steps from foot to top.
export interface Guide { y0: number; y1: number; ladder?: boolean; x: number; y: number; text: string; stair?: [number, number, number, number] }
export interface PropDef { type: 'crate' | 'bin' | 'drum' | 'wall' | 'car' | 'phone'; x: number; y: number; drop?: string }
export interface Room { id: string; stage?: number; name: string; bg: string; fg?: string; scale: number; w: number; h: number; floors: Rect[]; waves: Wave[]; exits: Exit[]; props: PropDef[]; start: [number, number]; noTimer?: boolean; bikes?: boolean; guide?: Guide[]; breaks?: { x0: number; x1: number; y0: number; y1: number; kind: 'glass' | 'wood' | 'metal' | 'brick' }[] }

const R = (x0: number, y0: number, x1: number, y1: number, ladder = false): Rect => ({ x0, y0, x1, y1, ladder });
// stairs from (xb, yb) at the bottom to (xt, yt) at the top
// step = [rise between treads, the y of one tread] when the art's steps are known, so feet land on each tread
const ST = (xb: number, yb: number, xt: number, yt: number, step?: [number, number]): Rect => ({ x0: Math.min(xb, xt) - 26, y0: yt, x1: Math.max(xb, xt) + 26, y1: yb, ladder: true, sx: [xb, xt], step });

export const STAGE: { start: string; start2: string; starts: Record<number, string>; rooms: Record<string, Room> } = { start: 'street', start2: 'quay', starts: { 1: 'street', 2: 'quay', 3: 'palace', 4: 'overpass', 5: 'ticket', 6: 'plaza', 7: 'penthouse' }, rooms: {} };
// which stage a room belongs to (rooms default to stage 1)
export const stageOf = (id: string) => STAGE.rooms[id]?.stage || 1;
export const LAST_STAGE = () => Math.max(...Object.keys(STAGE.starts).map(Number));

function room(r: Room) { STAGE.rooms[r.id] = r; }

// (filled in once the backgrounds are in; see bottom of file)
export function defineRooms(dims: Record<string, [number, number]>) {
  void dims; void R; void room;
}


// ---------------- KESSLER AVENUE (street, 4509x724 art at 1.25; the old 2172 px art starts at 1536, v59 block past the el from 3560) ----------------
room({
  id: 'street', name: 'KESSLER AVENUE', bg: 'street', scale: 1.25, bikes: true, w: 2715, h: 905,
  floors: [R(0, 668, 2222, 898)], start: [150, 770],
  // knock a thug into these at speed and they smash (phone box, pawn shop and diner windows, laundromat)
  breaks: [{ x0: 195, x1: 310, y0: 440, y1: 650, kind: 'glass' }, { x0: 330, x1: 470, y0: 470, y1: 610, kind: 'glass' }, { x0: 590, x1: 700, y0: 470, y1: 610, kind: 'glass' },
    { x0: 935, x1: 1080, y0: 480, y1: 645, kind: 'glass' }, { x0: 1210, x1: 1355, y0: 480, y1: 645, kind: 'glass' }, { x0: 1810, x1: 2050, y0: 455, y1: 640, kind: 'glass' }, { x0: 0, x1: 180, y0: 470, y1: 650, kind: 'brick' }, { x0: 1441, x1: 1690, y0: 498, y1: 649, kind: 'wood' }],
  props: [{ type: 'crate', x: 380, y: 720, drop: 'burger' }, { type: 'bin', x: 1010, y: 690, drop: 'soda' }, { type: 'crate', x: 1600, y: 860, drop: 'pipe' }, { type: 'drum', x: 2120, y: 700, drop: 'chicken' }],
  waves: [
    { trigger: R(330, 0, 3000, 2000), cam: [120, 365], spawns: [{ type: 'rivet', x: 0, y: 740, enter: 'right' }, { type: 'rivet', x: 0, y: 820, enter: 'left', delay: 0.8, v: 1 }, { type: 'strobe', x: 0, y: 860, enter: 'right', delay: 2.5 }] },
    { trigger: R(1150, 0, 3000, 2000), cam: [880, 365], spawns: [{ type: 'spoke', x: 0, y: 760, enter: 'right' }, { type: 'rivet', x: 0, y: 840, enter: 'left', delay: 1, v: 2 }, { type: 'vixie', x: 0, y: 700, enter: 'right', delay: 2.5, v: 1 }, { type: 'rivet', x: 0, y: 880, enter: 'right', delay: 4 }] },
    { trigger: R(1700, 0, 3000, 2000), cam: [1755, 365], say: 'ROAD BLOCKED!', spawns: [{ type: 'spoke', x: 0, y: 740, enter: 'left', v: 1 }, { type: 'strobe', x: 0, y: 850, enter: 'left', delay: 1 }, { type: 'rivet', x: 0, y: 800, enter: 'left', delay: 2.5, v: 3 }, { type: 'static', x: 0, y: 880, enter: 'left', delay: 8 }] },
  ],
  exits: [
    { r: R(470, 664, 585, 705), to: 'basement', spawn: [180, 640], mode: 'up', arrow: 'up', mark: [527, 585], label: 'PAWN SHOP', always: true, sound: 'door' },
    { r: R(1085, 664, 1210, 705), to: 'diner', spawn: [150, 560], mode: 'up', arrow: 'up', mark: [1147, 585], label: "DOT'S DINER", face: 1, afterWave: 0 },
  ],
});
// The avenue was lengthened on the left (v53) so a couple of screens of plain street come before the shops:
// everything above was laid out on the old art, so slide it right by the new stretch.
export const STREET_DX = 1920;
shiftRoom(STAGE.rooms.street, STREET_DX);
{ // the new stretch: the corner liquor store, the fenced lot with its billboard and wrecked car, the barber's and the bus stop
  const st = STAGE.rooms.street;
  st.start = [150, 770]; st.floors[0].x0 = 0;
  st.breaks!.push({ x0: 140, x1: 385, y0: 475, y1: 650, kind: 'metal' }, { x0: 455, x1: 985, y0: 470, y1: 650, kind: 'metal' }, { x0: 1158, x1: 1330, y0: 470, y1: 650, kind: 'metal' },
    { x0: 1392, x1: 1528, y0: 494, y1: 585, kind: 'glass' }, { x0: 1652, x1: 1872, y0: 470, y1: 650, kind: 'glass' });
  st.props.push({ type: 'drum', x: 480, y: 700, drop: 'soda' }, { type: 'crate', x: 1080, y: 850, drop: 'burger' }, { type: 'bin', x: 1600, y: 690, drop: 'cash' });
  const add = st.waves.length;
  st.waves.unshift(
    { trigger: R(560, 0, 5000, 2000), cam: [330, 365], spawns: [{ type: 'rivet', x: 0, y: 760, enter: 'right' }, { type: 'rivet', x: 0, y: 850, enter: 'left', delay: 1.2, v: 1 }, { type: 'spoke', x: 0, y: 720, enter: 'right', delay: 3 }] },
    { trigger: R(1380, 0, 5000, 2000), cam: [1140, 365], spawns: [{ type: 'strobe', x: 0, y: 740, enter: 'right' }, { type: 'rivet', x: 0, y: 860, enter: 'right', delay: 1, v: 2 }, { type: 'vixie', x: 0, y: 800, enter: 'left', delay: 2.8 }] },
  );
  st.exits.forEach((e) => { if (e.afterWave !== undefined) e.afterWave += st.waves.length - add; });
}
{ // v59 (Philip: the alley came too early): past the roadblock the avenue runs on under the el to a new block,
  // the corner pool hall, then the alley between it and the pawnbroker's grille. The alley is the way on, after the last fight.
  const st = STAGE.rooms.street;
  st.w = 5636; st.floors[0].x1 = 5620;
  st.breaks!.push({ x0: 4694, x1: 5031, y0: 494, y1: 612, kind: 'glass' }, { x0: 5469, x1: 5620, y0: 456, y1: 660, kind: 'metal' });
  st.props.push({ type: 'bin', x: 5200, y: 690, drop: 'burger' }, { type: 'crate', x: 4620, y: 860, drop: 'cash' });
  // v63 big breakables (ChatGPT art): parked cars at the kerb and a phone box on the pavement
  // Philip: keep them nicely paced, not cluttered. One car and one phone box, each standing in for a small prop, about a screen from the next breakable.
  st.props = st.props.filter((q) => !(q.type === 'bin' && q.x === 1600) && !(q.type === 'crate' && q.x === 4620));
  st.props.push({ type: 'car', x: 1700, y: 728, drop: 'chicken' }, { type: 'phone', x: 4580, y: 686, drop: 'cash' });
  st.waves.push({ trigger: R(4560, 0, 9000, 2000), cam: [4676, 365], say: 'POOL HALL CREW!', spawns: [{ type: 'grease', x: 5094, y: 672, enter: 'door', v: 1 }, { type: 'rivet', x: 0, y: 780, enter: 'right', delay: 0.8, v: 3 }, { type: 'spoke', x: 0, y: 860, enter: 'left', delay: 2, v: 2 }, { type: 'strobe', x: 5294, y: 672, enter: 'door', delay: 3.4, v: 1 }, { type: 'vixie', x: 0, y: 740, enter: 'right', delay: 5 }] });
  st.exits.push({ r: R(5235, 664, 5355, 705), to: 'alley', spawn: [180, 1440], mode: 'up', arrow: 'up', mark: [5294, 560], label: 'ALLEY', face: 1, afterWave: st.waves.length - 1 });
}
function shiftRoom(r: Room, dx: number) {
  const rx = (q: Rect) => { q.x0 += dx; q.x1 += dx; if (q.sx) q.sx = [q.sx[0] + dx, q.sx[1] + dx]; };
  r.w += dx; r.floors.forEach(rx); r.start = [r.start[0] + dx, r.start[1]];
  (r.breaks || []).forEach((b) => { b.x0 += dx; b.x1 += dx; });
  r.props.forEach((p) => { p.x += dx; });
  r.waves.forEach((w) => { rx(w.trigger); if (w.cam) w.cam = [w.cam[0] + dx, w.cam[1]]; w.spawns.forEach((sp) => { if (sp.x) sp.x += dx; }); });
  r.exits.forEach((e) => { rx(e.r); if (e.mark) e.mark = [e.mark[0] + dx, e.mark[1]]; });
}

// ---------------- DOT'S DINER (1774x887 art at 0.75) ----------------
room({
  id: 'diner', name: "DOT'S DINER", bg: 'diner', scale: 0.75, w: 1330, h: 665,
  floors: [R(20, 452, 1310, 660)], start: [150, 560],
  breaks: [{ x0: 525, x1: 635, y0: 240, y1: 430, kind: 'glass' }, { x0: 700, x1: 840, y0: 225, y1: 300, kind: 'glass' }],   // jukebox, pie cabinet
  props: [{ type: 'bin', x: 520, y: 470, drop: 'soda' }, { type: 'crate', x: 1080, y: 630, drop: 'chicken' }],
  waves: [
    { trigger: R(260, 0, 3000, 2000), cam: [120, 125], spawns: [{ type: 'rivet', x: 0, y: 520, enter: 'right', v: 2 }, { type: 'strobe', x: 0, y: 610, enter: 'right', delay: 1 }, { type: 'rivet', x: 0, y: 560, enter: 'left', delay: 2.5, v: 1 }] },
    { trigger: R(700, 0, 3000, 2000), cam: [370, 125], spawns: [{ type: 'grease', x: 1250, y: 470, enter: 'door', v: 2 }, { type: 'rivet', x: 1250, y: 470, enter: 'door', delay: 1.8, v: 3 }, { type: 'strobe', x: 0, y: 600, enter: 'left', delay: 3, v: 2 }, { type: 'spoke', x: 0, y: 540, enter: 'right', delay: 4.5 }] },
  ],
  exits: [
    { r: R(0, 448, 120, 520), to: 'street', spawn: [1147 + STREET_DX, 715], mode: 'up', arrow: 'up', mark: [75, 330], label: 'STREET', always: true, face: 1 },
  ],
});

// ---------------- PAWN SHOP BASEMENT (1672x941 art at 0.75): optional side room, down the stairs ----------------
room({
  id: 'basement', name: 'PAWN SHOP BASEMENT', bg: 'basement', scale: 0.75, w: 1254, h: 706,
  breaks: [{ x0: 400, x1: 520, y0: 170, y1: 370, kind: 'glass' }],
  floors: [R(30, 482, 1240, 700), R(95, 186, 215, 490, true)], start: [150, 200],
  props: [{ type: 'crate', x: 1080, y: 520, drop: 'gold' }, { type: 'crate', x: 1160, y: 600, drop: 'cash' }, { type: 'drum', x: 520, y: 500, drop: 'chicken' }, { type: 'bin', x: 760, y: 660, drop: 'pipe' }, { type: 'wall', x: 360, y: 488, drop: '1up' }],
  waves: [
    { trigger: R(250, 470, 3000, 2000), cam: [150, 166], say: 'STOLEN GOODS!', spawns: [{ type: 'rivet', x: 0, y: 560, enter: 'right', v: 3 }, { type: 'spoke', x: 0, y: 640, enter: 'right', delay: 0.8, v: 3 }, { type: 'rivet', x: 0, y: 520, enter: 'right', delay: 2.4, v: 1 }] },
  ],
  exits: [
    { r: R(60, 180, 225, 214), to: 'street', spawn: [527 + STREET_DX, 715], mode: 'up', arrow: 'up', mark: [150, 110], label: 'BACK UP', always: true, face: 1 },
  ],
});

// ---------------- BACK ALLEY (1293x1536 art at 1.0): tall room, two fire-escape landings, ladder to the roof. Widened on the left (29 Nov) so the stairs' foot sits away from the edge ----------------
room({
  id: 'alley', name: 'BACK ALLEY', bg: 'alley', scale: 1, w: 1293, h: 1536,
  breaks: [{ x0: 682, x1: 915, y0: 1210, y1: 1345, kind: 'metal' }, { x0: 945, x1: 1060, y0: 1220, y1: 1345, kind: 'metal' }, { x0: 470, x1: 670, y0: 1170, y1: 1340, kind: 'brick' }, { x0: 30, x1: 250, y0: 1080, y1: 1340, kind: 'brick' }],
  floors: [
    R(0, 1360, 1293, 1530),            // wet alley floor
    ST(227, 1366, 587, 904, [31.1, 1211]),   // lower stairs (foot on the pavement), through the middle of the treads
    R(379, 888, 1224, 920),            // second-floor landing
    ST(810, 906, 1139, 546, [30, 870]),    // upper stairs
    R(379, 530, 1224, 560),            // third-floor landing
    R(1087, 172, 1137, 552, true),     // ladder to the roof
  ],
  guide: [
    { y0: 150, y1: 530, ladder: true, x: 1112, y: 180, text: 'KEEP CLIMBING TO THE ROOF' },
    { y0: 560, y1: 900, ladder: true, x: 1139, y: 548, text: 'KEEP GOING UP THE STAIRS', stair: [810, 906, 1139, 546] },
    { y0: 900, y1: 1370, ladder: true, x: 587, y: 904, text: 'KEEP GOING UP THE STAIRS', stair: [227, 1366, 587, 904] },
    { y0: 515, y1: 575, x: 1112, y: 550, text: 'LADDER TO THE ROOF: STAND ON IT, PRESS UP' },
    { y0: 870, y1: 930, x: 825, y: 904, text: 'NEXT STAIRS ON THE RIGHT: WALK ONTO THEM', stair: [810, 906, 1139, 546] },
    { y0: 1340, y1: 1540, x: 240, y: 1368, text: 'FIRE ESCAPE ON THE LEFT: WALK UP THE STAIRS', stair: [227, 1366, 587, 904] },
  ],
  start: [180, 1440],
  props: [{ type: 'bin', x: 609, y: 1395, drop: 'soda' }, { type: 'crate', x: 969, y: 1420, drop: 'pipe' }, { type: 'crate', x: 519, y: 904, drop: 'chicken' }, { type: 'drum', x: 689, y: 545, drop: 'cash' }],
  waves: [
    { side: 'right', trigger: R(200, 1340, 1400, 1600), cam: [166, 996], spawns: [{ type: 'rivet', x: 889, y: 1430, enter: 'drop' }, { type: 'strobe', x: 0, y: 1470, enter: 'right', delay: 1.2, v: 1 }, { type: 'rivet', x: 0, y: 1400, enter: 'left', delay: 2.6, v: 2 }] },
    { side: 'right', trigger: R(0, 880, 1293, 925), cam: [240, 538], say: 'WATCH YOUR STEP!', spawns: [{ type: 'spoke', x: 989, y: 904, enter: 'drop', v: 1, roof: true }, { type: 'rivet', x: 1119, y: 908, enter: 'right', delay: 1.4 }, { type: 'rivet', x: 739, y: 900, enter: 'drop', delay: 2.8, v: 3, roof: true }] },
    { side: 'right', trigger: R(0, 522, 1293, 565), cam: [240, 178], spawns: [{ type: 'vixie', x: 569, y: 545, enter: 'drop', v: 2 }, { type: 'spoke', x: 909, y: 545, enter: 'drop', delay: 1, v: 3 }, { type: 'rivet', x: 469, y: 548, enter: 'drop', delay: 2.8, v: 1 }] },
  ],
  exits: [
    { r: R(0, 1388, 30, 1530), to: 'street', spawn: [5294, 715], mode: 'walk', arrow: 'left', mark: [60, 1330], label: 'STREET', always: true, face: 1 },
    { r: R(1074, 160, 1149, 205), to: 'roof', spawn: [300, 700], mode: 'up', arrow: 'up', mark: [1112, 120], label: 'ROOF', sound: 'climb' },
  ],
});

// ---------------- ROOFTOPS (2172x724 art at 1.25): run across to the cinema skylight ----------------
room({
  id: 'roof', name: 'ROOFTOPS', bg: 'roof', scale: 1.25, w: 2715, h: 905,
  breaks: [{ x0: 407, x1: 649, y0: 437, y1: 588, kind: 'metal' }, { x0: 679, x1: 1010, y0: 332, y1: 588, kind: 'wood' }, { x0: 1720, x1: 1990, y0: 437, y1: 588, kind: 'metal' }],
  floors: [R(0, 592, 450, 752), R(450, 592, 2010, 900), R(2010, 662, 2715, 900)], start: [300, 700],
  props: [{ type: 'drum', x: 70, y: 640, drop: '1up' }, { type: 'bin', x: 560, y: 790, drop: 'burger' }, { type: 'drum', x: 1180, y: 640, drop: 'chicken' }, { type: 'crate', x: 1500, y: 860, drop: 'cash' }],
  waves: [
    { trigger: R(520, 0, 3000, 2000), cam: [330, 365], spawns: [{ type: 'strobe', x: 0, y: 700, enter: 'right', v: 3 }, { type: 'rivet', x: 700, y: 820, enter: 'drop', delay: 0.8, v: 2 }, { type: 'spoke', x: 0, y: 860, enter: 'right', delay: 2.4, v: 2 }] },
    { trigger: R(1500, 0, 3000, 2000), cam: [1755, 365], say: 'NO WAY DOWN!', spawns: [{ type: 'spoke', x: 0, y: 720, enter: 'right', v: 3 }, { type: 'strobe', x: 0, y: 860, enter: 'left', delay: 0.6, v: 1 }, { type: 'rivet', x: 2300, y: 800, enter: 'drop', delay: 2, v: 3 }, { type: 'static', x: 0, y: 760, enter: 'right', delay: 3.6, v: 2 }, { type: 'grease', x: 0, y: 840, enter: 'left', delay: 5 }] },
    // mid-boss: the Rust Dogs' leader drops off the water tower
    { trigger: R(1500, 0, 3000, 2000), cam: [1755, 365], spawns: [{ type: 'mama', x: 2250, y: 790, enter: 'drop', delay: 0.6 }, { type: 'rivet', x: 0, y: 720, enter: 'left', delay: 7, v: 1 }, { type: 'rivet', x: 0, y: 860, enter: 'right', delay: 14, v: 2 }] },
  ],
  exits: [
    { r: R(2150, 662, 2560, 700), to: 'cinema', spawn: [760, 770], mode: 'up', arrow: 'down', mark: [2345, 520], label: 'JUMP IN!', sound: 'crash', fall: true },
  ],
});

// ---------------- THE ROXY (1672x941 art at 1.0): boss room. Balcony + stairs on the left, curtain door in the middle ----------------
room({
  id: 'cinema', name: 'THE ROXY', bg: 'cinema', scale: 1, w: 1672, h: 941,
  breaks: [{ x0: 10, x1: 170, y0: 490, y1: 630, kind: 'wood' }, { x0: 680, x1: 775, y0: 540, y1: 600, kind: 'wood' }, { x0: 1425, x1: 1510, y0: 570, y1: 635, kind: 'wood' }],   // flight cases and crates
  floors: [
    R(20, 652, 1650, 930),             // stalls floor (seats ripped out)
    ST(441, 652, 632, 378),            // stairs up to the balcony (down the middle of the steps)
    R(612, 360, 800, 392),             // stair landing
    R(612, 326, 668, 372),             // landing onto the balcony
    { x0: 20, y0: 329, x1: 660, y1: 347, sk: 0.188 },   // balcony: along the front edge, rising to the left with the curve
  ],
  start: [760, 770],
  props: [{ type: 'crate', x: 250, y: 700, drop: 'chicken' }, { type: 'bin', x: 1120, y: 880, drop: 'soda' }, { type: 'crate', x: 1480, y: 700, drop: 'burger' }],
  waves: [
    { trigger: R(0, 600, 1700, 1000), cam: [330, -1], say: 'WELCOME TO THE ROXY', spawns: [{ type: 'rivet', x: 160, y: 244, enter: 'here', delay: 1, v: 1 }, { type: 'rivet', x: 330, y: 276, enter: 'here', delay: 1.6, v: 3 }, { type: 'strobe', x: 0, y: 820, enter: 'right', delay: 3, v: 2 }] },
    { trigger: R(0, 0, 1700, 1000), cam: [330, -1], boss: true, spawns: [{ type: 'bulkhead', x: 918, y: 662, enter: 'door' }, { type: 'rivet', x: 200, y: 252, enter: 'here', delay: 9, v: 2 }, { type: 'spoke', x: 0, y: 860, enter: 'right', delay: 14, v: 1 }, { type: 'vixie', x: 420, y: 345, enter: 'here', delay: 20, v: 3 }, { type: 'spoke', x: 0, y: 760, enter: 'left', delay: 28, v: 3 }] },
  ],
  exits: [],
});

// ---------------- TEST STAGE (God mode): the basement with nobody in it; try moves on a training dummy ----------------
room({
  id: 'test', name: 'TEST STAGE', bg: 'basement', scale: 0.75, w: 1254, h: 706, noTimer: true,
  floors: [R(30, 482, 1240, 700), R(95, 186, 215, 490, true)], start: [560, 600],
  props: [{ type: 'crate', x: 1080, y: 520 }, { type: 'drum', x: 1160, y: 640 }, { type: 'bin', x: 300, y: 660 }],
  waves: [],
  exits: [],
});

// ================= STAGE 2: RIVERTOWN DOCKS =================
// ---------------- THE QUAY (1774x887 art at 1.25) ----------------
room({
  id: 'quay', name: 'RIVERTOWN DOCKS', bg: 'quay', scale: 1.25, bikes: true, w: 2218, h: 1109,
  breaks: [{ x0: 680, x1: 970, y0: 520, y1: 742, kind: 'metal' }, { x0: 990, x1: 1230, y0: 510, y1: 742, kind: 'metal' }, { x0: 1230, x1: 1470, y0: 510, y1: 742, kind: 'metal' }, { x0: 1525, x1: 1665, y0: 480, y1: 742, kind: 'brick' }, { x0: 2075, x1: 2210, y0: 480, y1: 742, kind: 'brick' }],
  floors: [R(0, 764, 2218, 1000)], start: [160, 900],
  props: [{ type: 'drum', x: 520, y: 790, drop: 'soda' }, { type: 'car', x: 1080, y: 800, drop: 'burger' }, { type: 'crate', x: 1660, y: 975, drop: 'pipe' }, { type: 'crate', x: 1560, y: 800, drop: 'chicken' }, { type: 'drum', x: 2120, y: 960, drop: 'cash' }],
  waves: [
    { trigger: R(360, 0, 3000, 2000), cam: [150, 465], say: 'WELCOME TO THE DOCKS', spawns: [{ type: 'rivet', x: 0, y: 840, enter: 'right', v: 2 }, { type: 'rivet', x: 0, y: 950, enter: 'left', delay: 0.6, v: 3 }, { type: 'spoke', x: 0, y: 900, enter: 'right', delay: 2 }, { type: 'strobe', x: 0, y: 975, enter: 'right', delay: 3.4, v: 1 }] },
    { trigger: R(1250, 0, 3000, 2000), cam: [1258, 465], spawns: [{ type: 'grease', x: 0, y: 820, enter: 'right', v: 1 }, { type: 'rivet', x: 0, y: 960, enter: 'left', delay: 1, v: 1 }, { type: 'vixie', x: 0, y: 900, enter: 'right', delay: 2.2, v: 2 }, { type: 'spoke', x: 0, y: 975, enter: 'left', delay: 4, v: 3 }, { type: 'static', x: 0, y: 860, enter: 'right', delay: 6 }] },
  ],
  exits: [
    { r: R(1700, 758, 1975, 805), to: 'warehouse', spawn: [120, 760], mode: 'up', arrow: 'up', mark: [1837, 600], label: 'WAREHOUSE 9', face: 1, sound: 'door' },
  ],
});

// ---------------- WAREHOUSE 9 (1774x887 art at 1.0): floor, stairs on the left up to a catwalk, YARD door up there, COLD STORE on the right ----------------
room({
  id: 'warehouse', name: 'WAREHOUSE 9', bg: 'warehouse', scale: 1, w: 1774, h: 887,
  floors: [R(20, 634, 1760, 882), ST(100, 642, 262, 362), R(240, 342, 1740, 372)], start: [120, 760],
  breaks: [{ x0: 440, x1: 620, y0: 400, y1: 620, kind: 'wood' }, { x0: 1220, x1: 1390, y0: 500, y1: 625, kind: 'wood' }, { x0: 760, x1: 930, y0: 420, y1: 600, kind: 'metal' }],
  guide: [
    { y0: 600, y1: 900, x: 100, y: 642, text: 'STAIRS ON THE LEFT: WALK UP THEM', stair: [100, 642, 262, 362] },
    { y0: 360, y1: 650, ladder: true, x: 262, y: 362, text: 'KEEP GOING UP THE STAIRS', stair: [100, 642, 262, 362] },
  ],
  props: [{ type: 'drum', x: 720, y: 650, drop: 'burger' }, { type: 'crate', x: 1040, y: 840, drop: 'bat' }, { type: 'bin', x: 1600, y: 360, drop: 'cash' }, { type: 'crate', x: 520, y: 360, drop: 'chicken' }],
  waves: [
    { trigger: R(330, 600, 3000, 2000), cam: [120, 347], spawns: [{ type: 'rivet', x: 0, y: 700, enter: 'right', v: 1 }, { type: 'spoke', x: 0, y: 800, enter: 'right', delay: 0.8, v: 2 }, { type: 'rivet', x: 700, y: 760, enter: 'drop', delay: 1.6, v: 3 }, { type: 'grease', x: 0, y: 860, enter: 'right', delay: 3.2, v: 2 }] },
    { trigger: R(330, 600, 3000, 2000), cam: [120, 347], say: 'MIND THE FORKLIFT!', spawns: [{ type: 'strobe', x: 0, y: 700, enter: 'right', v: 3 }, { type: 'vixie', x: 0, y: 660, enter: 'right', delay: 1, v: 1 }, { type: 'static', x: 0, y: 840, enter: 'left', delay: 2.2, v: 1 }, { type: 'rivet', x: 950, y: 760, enter: 'drop', delay: 3.6, v: 2 }, { type: 'spoke', x: 0, y: 780, enter: 'right', delay: 5.5, v: 1 }] },
    { trigger: R(240, 330, 1760, 380), cam: [470, 90], spawns: [{ type: 'rivet', x: 872, y: 350, enter: 'door', v: 3 }, { type: 'strobe', x: 1500, y: 356, enter: 'here', delay: 0.8, v: 2 }, { type: 'spoke', x: 872, y: 350, enter: 'door', delay: 2.4, v: 1 }] },
  ],
  exits: [
    { r: R(0, 634, 30, 882), to: 'quay', spawn: [1837, 800], mode: 'walk', arrow: 'left', mark: [60, 560], label: 'QUAY', always: true, face: 1 },
    { r: R(800, 336, 945, 360), to: 'stacks', spawn: [140, 1400], mode: 'up', arrow: 'up', mark: [872, 230], label: 'YARD', face: 1, sound: 'door' },
    { r: R(1470, 628, 1690, 655), to: 'coldstore', spawn: [150, 600], mode: 'up', arrow: 'up', mark: [1580, 520], label: 'COLD STORE', always: true, face: 1, sound: 'door' },
  ],
});

// ---------------- CONTAINER STACKS (1024x1536 art at 1.0): tall room, climb three ladders to the crane ----------------
room({
  id: 'stacks', name: 'THE CONTAINER STACKS', bg: 'stacks', scale: 1, w: 1024, h: 1536,
  breaks: [{ x0: 320, x1: 540, y0: 960, y1: 1240, kind: 'metal' }, { x0: 560, x1: 770, y0: 960, y1: 1240, kind: 'metal' }, { x0: 900, x1: 1020, y0: 1070, y1: 1240, kind: 'wood' }, { x0: 260, x1: 480, y0: 640, y1: 890, kind: 'metal' }, { x0: 500, x1: 700, y0: 640, y1: 890, kind: 'metal' }, { x0: 416, x1: 776, y0: 400, y1: 600, kind: 'metal' }],
  floors: [
    R(0, 1262, 1024, 1530),            // the yard
    R(125, 905, 175, 1268, true),      // ladder 1 (left) up to the first roof
    R(10, 905, 1020, 934),             // first roof
    R(797, 618, 847, 912, true),       // ladder 2 (right)
    R(20, 618, 1020, 642),             // second roof
    R(863, 372, 913, 624, true),       // ladder 3 (right, just past ladder 2) to the top
    R(110, 372, 1020, 394),            // top of the stack, under the crane
  ],
  guide: [
    { y0: 360, y1: 400, x: 930, y: 380, text: 'THE CRANE: STAND AT ITS FOOT, PRESS UP' },
    { y0: 372, y1: 624, ladder: true, x: 888, y: 380, text: 'KEEP CLIMBING' },
    { y0: 600, y1: 660, x: 888, y: 630, text: 'NEXT LADDER, JUST TO THE RIGHT: PRESS UP' },
    { y0: 618, y1: 912, ladder: true, x: 822, y: 625, text: 'KEEP CLIMBING' },
    { y0: 890, y1: 950, x: 822, y: 920, text: 'LADDER ON THE RIGHT: STAND ON IT, PRESS UP' },
    { y0: 905, y1: 1268, ladder: true, x: 150, y: 912, text: 'KEEP CLIMBING' },
    { y0: 1240, y1: 1540, x: 150, y: 1270, text: 'LADDER ON THE LEFT: STAND ON IT, PRESS UP' },
  ],
  start: [140, 1400],
  props: [{ type: 'drum', x: 850, y: 1290, drop: 'burger' }, { type: 'crate', x: 520, y: 1480, drop: 'pipe' }, { type: 'crate', x: 600, y: 925, drop: 'chicken' }, { type: 'drum', x: 560, y: 632, drop: 'cash' }, { type: 'wall', x: 560, y: 1272, drop: '1up' }],
  waves: [
    { trigger: R(200, 1240, 1100, 1600), cam: [32, 996], spawns: [{ type: 'rivet', x: 700, y: 1400, enter: 'drop', v: 1 }, { type: 'spoke', x: 0, y: 1460, enter: 'right', delay: 1, v: 2 }, { type: 'strobe', x: 0, y: 1330, enter: 'right', delay: 2.4, v: 3 }, { type: 'rivet', x: 0, y: 1500, enter: 'left', delay: 3.8 }] },
    { trigger: R(0, 895, 1024, 940), cam: [32, 560], say: 'DON\'T LOOK DOWN!', spawns: [{ type: 'vixie', x: 600, y: 920, enter: 'drop', v: 3 }, { type: 'rivet', x: 900, y: 922, enter: 'drop', delay: 1.2, v: 2 }, { type: 'static', x: 380, y: 920, enter: 'drop', delay: 2.8, v: 2 }] },
    { trigger: R(0, 610, 1024, 648), cam: [32, 270], spawns: [{ type: 'spoke', x: 600, y: 630, enter: 'drop', v: 3 }, { type: 'strobe', x: 900, y: 632, enter: 'drop', delay: 1, v: 1 }, { type: 'grease', x: 420, y: 630, enter: 'drop', delay: 2.6, v: 3 }] },
  ],
  exits: [
    { r: R(0, 1290, 30, 1530), to: 'warehouse', spawn: [872, 352], mode: 'walk', arrow: 'left', mark: [60, 1230], label: 'WAREHOUSE', always: true, face: 1 },
    { r: R(870, 366, 1000, 394), to: 'crane', spawn: [200, 760], mode: 'up', arrow: 'up', mark: [935, 250], label: 'THE CRANE', sound: 'climb' },
  ],
});

// ---------------- THE CRANE (1774x887 art at 1.3): the gantry high over the docks; HOOK, the crane driver, waits by his cab ----------------
room({
  id: 'crane', name: 'THE CRANE', bg: 'crane', scale: 1.3, w: 2306, h: 1153,
  breaks: [{ x0: 100, x1: 480, y0: 610, y1: 748, kind: 'metal' }, { x0: 480, x1: 860, y0: 610, y1: 748, kind: 'metal' }, { x0: 860, x1: 1240, y0: 610, y1: 748, kind: 'metal' }, { x0: 1240, x1: 1620, y0: 610, y1: 748, kind: 'metal' }],
  floors: [R(0, 772, 2306, 958)], start: [200, 860],
  props: [{ type: 'drum', x: 620, y: 790, drop: 'chicken' }, { type: 'crate', x: 1260, y: 930, drop: 'burger' }],
  waves: [
    { trigger: R(380, 0, 3000, 2000), cam: [150, 520], say: 'BLOWING A GALE UP HERE!', spawns: [{ type: 'rivet', x: 0, y: 820, enter: 'right', v: 3 }, { type: 'strobe', x: 0, y: 920, enter: 'right', delay: 0.8, v: 2 }, { type: 'rivet', x: 0, y: 880, enter: 'left', delay: 2.2, v: 1 }, { type: 'spoke', x: 0, y: 800, enter: 'right', delay: 3.6, v: 2 }] },
    // mid-boss: Hook swings out of his cab
    { trigger: R(1350, 0, 3000, 2000), cam: [1346, 520], spawns: [{ type: 'hook', x: 1900, y: 850, enter: 'drop', delay: 0.6 }, { type: 'rivet', x: 0, y: 800, enter: 'left', delay: 8, v: 2 }, { type: 'rivet', x: 0, y: 930, enter: 'left', delay: 16, v: 3 }] },
  ],
  exits: [
    { r: R(0, 772, 30, 958), to: 'stacks', spawn: [935, 384], mode: 'walk', arrow: 'left', mark: [60, 700], label: 'BACK DOWN', always: true, face: -1 },
    { r: R(2150, 772, 2306, 820), to: 'ship', spawn: [420, 820], mode: 'up', arrow: 'down', mark: [2230, 640], label: 'JUMP ONTO THE SHIP!', sound: 'crash', fall: true },
  ],
});

// ---------------- THE RUSTY MARY (1774x887 art at 1.0): the ship deck, boss room. KNUCKLES KANE comes out of the wheelhouse ----------------
room({
  id: 'ship', name: 'THE RUSTY MARY', bg: 'ship', scale: 1, w: 1774, h: 887,
  floors: [R(20, 590, 1760, 815)], start: [420, 700],
  breaks: [{ x0: 90, x1: 195, y0: 450, y1: 580, kind: 'wood' }, { x0: 1180, x1: 1340, y0: 430, y1: 575, kind: 'wood' }, { x0: 230, x1: 420, y0: 450, y1: 588, kind: 'metal' }, { x0: 690, x1: 1000, y0: 480, y1: 585, kind: 'metal' }],
  props: [{ type: 'drum', x: 70, y: 610, drop: 'chicken' }, { type: 'crate', x: 980, y: 790, drop: 'burger' }, { type: 'drum', x: 1720, y: 640, drop: 'soda' }],
  waves: [
    { trigger: R(0, 0, 1800, 1000), cam: [100, 347], say: 'ALL ABOARD!', spawns: [{ type: 'spoke', x: 0, y: 650, enter: 'right', delay: 0.6, v: 3 }, { type: 'grease', x: 0, y: 760, enter: 'right', delay: 1.4, v: 1 }, { type: 'static', x: 0, y: 700, enter: 'left', delay: 3, v: 3 }, { type: 'spoke', x: 0, y: 790, enter: 'right', delay: 4.5, v: 2 }] },
    { trigger: R(0, 0, 1800, 1000), cam: [814, 347], boss: true, spawns: [{ type: 'kane', x: 1510, y: 596, enter: 'door' }, { type: 'spoke', x: 0, y: 700, enter: 'left', delay: 10, v: 1 }, { type: 'grease', x: 0, y: 780, enter: 'right', delay: 18, v: 3 }, { type: 'strobe', x: 0, y: 640, enter: 'left', delay: 26, v: 2 }, { type: 'spoke', x: 0, y: 760, enter: 'right', delay: 34, v: 3 }] },
  ],
  exits: [],
});

// ---------------- COLD STORE (1774x887 art at 1.0): optional side room behind the frosted door, the Rust Dogs' stash ----------------
room({
  id: 'coldstore', name: 'COLD STORE', bg: 'coldstore', scale: 1, w: 1774, h: 887,
  floors: [R(20, 604, 1760, 880)], start: [190, 680],
  breaks: [{ x0: 430, x1: 640, y0: 440, y1: 590, kind: 'wood' }, { x0: 760, x1: 940, y0: 430, y1: 590, kind: 'wood' }, { x0: 1560, x1: 1680, y0: 270, y1: 400, kind: 'glass' }, { x0: 1120, x1: 1480, y0: 470, y1: 590, kind: 'metal' }],
  props: [{ type: 'crate', x: 1200, y: 630, drop: 'gold' }, { type: 'crate', x: 1320, y: 700, drop: 'cash' }, { type: 'drum', x: 1650, y: 640, drop: 'chicken' }, { type: 'wall', x: 1560, y: 610, drop: '1up' }],
  waves: [
    { trigger: R(380, 600, 3000, 2000), cam: [120, 347], say: 'SMUGGLED GOODS!', spawns: [{ type: 'rivet', x: 0, y: 700, enter: 'right', v: 3 }, { type: 'vixie', x: 0, y: 800, enter: 'right', delay: 0.8, v: 3 }, { type: 'grease', x: 0, y: 660, enter: 'right', delay: 2.4, v: 2 }, { type: 'rivet', x: 0, y: 840, enter: 'left', delay: 4 }] },
  ],
  exits: [
    { r: R(60, 598, 320, 630), to: 'warehouse', spawn: [1580, 690], mode: 'up', arrow: 'up', mark: [190, 470], label: 'WAREHOUSE', always: true, face: -1, sound: 'door' },
  ],
});

for (const id of ['quay', 'warehouse', 'coldstore', 'stacks', 'crane', 'ship']) STAGE.rooms[id].stage = 2;

// ================= STAGE 3: THE ROLLER PALACE (Neon Saints turf, boss DJ Halo) =================
// ---------------- OUTSIDE THE ROLLER PALACE (1536x1024 art at 1.25): wet pavement, bus shelter, ticket booth, doors on the right ----------------
room({
  id: 'palace', stage: 3, name: 'THE ROLLER PALACE', bg: 'palace', scale: 1.25, w: 1920, h: 1280,
  floors: [R(0, 752, 1920, 1010)], start: [150, 861],
  breaks: [{ x0: 94, x1: 525, y0: 600, y1: 745, kind: 'metal' }, { x0: 540, x1: 890, y0: 480, y1: 745, kind: 'glass' }, { x0: 925, x1: 1140, y0: 495, y1: 750, kind: 'glass' }, { x0: 1190, x1: 1330, y0: 440, y1: 650, kind: 'glass' }],
  props: [{ type: 'bin', x: 300, y: 780, drop: 'soda' }, { type: 'car', x: 760, y: 942, drop: 'burger' }, { type: 'drum', x: 1200, y: 787, drop: 'pipe' }, { type: 'crate', x: 1820, y: 935, drop: 'cash' }],
  waves: [
    { trigger: R(320, 0, 3000, 2000), cam: [80, 480], say: 'NEON SAINTS TURF', spawns: [{ type: 'strobe', x: 0, y: 802, enter: 'right', v: 0 }, { type: 'vixie', x: 0, y: 905, enter: 'right', delay: 0.8, v: 1 }, { type: 'static', x: 0, y: 861, enter: 'left', delay: 2.2, v: 2 }, { type: 'strobe', x: 0, y: 964, enter: 'right', delay: 3.6, v: 3 }, { type: 'spoke', x: 0, y: 839, enter: 'right', delay: 5.2, v: 1 }] },
    { trigger: R(1000, 0, 3000, 2000), cam: [960, 480], spawns: [{ type: 'vixie', x: 0, y: 802, enter: 'right', v: 3 }, { type: 'static', x: 0, y: 920, enter: 'right', delay: 0.8, v: 0 }, { type: 'strobe', x: 1580, y: 765, enter: 'door', delay: 1.8, v: 2 }, { type: 'rivet', x: 0, y: 861, enter: 'left', delay: 3, v: 2 }, { type: 'vixie', x: 1580, y: 765, enter: 'door', delay: 4.4, v: 0 }, { type: 'static', x: 0, y: 964, enter: 'right', delay: 6, v: 3 }] },
  ],
  exits: [
    { r: R(1430, 746, 1735, 792), to: 'lobby', spawn: [140, 900], mode: 'up', arrow: 'up', mark: [1580, 600], label: 'ROLLER PALACE', face: 1, sound: 'door' },
  ],
});

// ---------------- THE LOBBY (1536x1024 art at 1.15): skate hire, arcade cabinets, snack bar, photo booth, RINK arch on the right ----------------
room({
  id: 'lobby', stage: 3, name: 'ROLLER PALACE LOBBY', bg: 'lobby', scale: 1.15, w: 1766, h: 1178,
  floors: [R(0, 716, 1766, 990)], start: [140, 836],
  breaks: [{ x0: 0, x1: 448, y0: 380, y1: 736, kind: 'wood' }, { x0: 458, x1: 782, y0: 449, y1: 704, kind: 'glass' }, { x0: 828, x1: 1242, y0: 449, y1: 704, kind: 'glass' }, { x0: 1236, x1: 1426, y0: 345, y1: 704, kind: 'wood' }],
  props: [{ type: 'bin', x: 820, y: 732, drop: 'chicken' }, { type: 'crate', x: 520, y: 941, drop: 'bat' }, { type: 'drum', x: 1340, y: 935, drop: 'gold' }],
  waves: [
    { trigger: R(300, 0, 3000, 2000), cam: [60, 450], say: 'NO SKATES, NO ENTRY!', spawns: [{ type: 'static', x: 0, y: 758, enter: 'right', v: 1 }, { type: 'strobe', x: 0, y: 876, enter: 'right', delay: 0.6, v: 2 }, { type: 'vixie', x: 0, y: 941, enter: 'left', delay: 1.8, v: 3 }, { type: 'grease', x: 0, y: 810, enter: 'right', delay: 3.2, v: 0 }, { type: 'strobe', x: 0, y: 902, enter: 'left', delay: 4.8, v: 1 }] },
    { trigger: R(900, 0, 3000, 2000), cam: [806, 450], spawns: [{ type: 'vixie', x: 1600, y: 725, enter: 'door', v: 1 }, { type: 'static', x: 0, y: 863, enter: 'right', delay: 0.8, v: 3 }, { type: 'strobe', x: 1600, y: 725, enter: 'door', delay: 2, v: 0 }, { type: 'spoke', x: 0, y: 928, enter: 'left', delay: 3.4, v: 2 }, { type: 'vixie', x: 0, y: 784, enter: 'right', delay: 5, v: 2 }, { type: 'static', x: 1600, y: 725, enter: 'door', delay: 6.6, v: 0 }] },
  ],
  exits: [
    { r: R(1470, 710, 1740, 756), to: 'rink', spawn: [160, 950], mode: 'up', arrow: 'up', mark: [1600, 560], label: 'RINK', face: 1, sound: 'door' },
  ],
});

// ---------------- THE RINK (1536x1024 art at 1.3): glossy skating floor, stands behind the rail, DJ Halo's stage on the right ----------------
room({
  id: 'rink', stage: 3, name: 'THE RINK', bg: 'rink', scale: 1.3, w: 1997, h: 1331,
  floors: [R(0, 814, 1997, 1065)], start: [160, 950],
  breaks: [{ x0: 1345, x1: 1540, y0: 390, y1: 676, kind: 'metal' }, { x0: 1880, x1: 1997, y0: 370, y1: 676, kind: 'metal' }],
  props: [{ type: 'crate', x: 420, y: 826, drop: 'burger' }, { type: 'bin', x: 1000, y: 1031, drop: 'soda' }],
  waves: [
    { trigger: R(300, 0, 3000, 2000), cam: [0, 525], say: 'SKATE OR DIE!', spawns: [{ type: 'strobe', x: 0, y: 855, enter: 'right', v: 1 }, { type: 'vixie', x: 0, y: 974, enter: 'right', delay: 0.6, v: 0 }, { type: 'static', x: 0, y: 912, enter: 'left', delay: 1.6, v: 3 }, { type: 'strobe', x: 0, y: 1021, enter: 'right', delay: 3, v: 2 }, { type: 'vixie', x: 0, y: 836, enter: 'left', delay: 4.4, v: 1 }, { type: 'static', x: 0, y: 950, enter: 'right', delay: 6, v: 0 }] },
    { trigger: R(700, 0, 3000, 2000), cam: [1037, 525], boss: true, spawns: [{ type: 'halo', x: 1668, y: 820, enter: 'door' }, { type: 'vixie', x: 0, y: 902, enter: 'left', delay: 12, v: 2 }, { type: 'static', x: 0, y: 997, enter: 'right', delay: 20, v: 1 }, { type: 'strobe', x: 0, y: 855, enter: 'left', delay: 28, v: 3 }, { type: 'vixie', x: 0, y: 974, enter: 'right', delay: 36, v: 0 }] },
  ],
  exits: [],
});

// ================= STAGE 4: ROUTE 9 OVERPASS (Chrome Jackals turf, boss Torque) =================
// ---------------- THE OVERPASS (2592x1024 art at 1.15, middle stretch repeated): wet highway, crash barrier, EXIT 9 ramp on the right ----------------
room({
  id: 'overpass', stage: 4, name: 'ROUTE 9 OVERPASS', bg: 'overpass', scale: 1.15, bikes: true, w: 2981, h: 1178,
  floors: [R(0, 744, 2981, 975)], start: [150, 870],
  props: [{ type: 'drum', x: 420, y: 770, drop: 'soda' }, { type: 'car', x: 1150, y: 960, drop: 'burger' }, { type: 'crate', x: 1700, y: 790, drop: 'pipe' }, { type: 'drum', x: 2300, y: 955, drop: 'chicken' }, { type: 'car', x: 2560, y: 800, drop: 'cash' }],
  waves: [
    { trigger: R(320, 0, 4000, 2000), cam: [60, 420], say: 'JACKALS ON THE ROAD!', spawns: [{ type: 'spoke', x: 0, y: 800, enter: 'right', v: 0 }, { type: 'grease', x: 0, y: 950, enter: 'right', delay: 0.8, v: 1 }, { type: 'spoke', x: 0, y: 880, enter: 'left', delay: 2.2, v: 2 }, { type: 'rivet', x: 0, y: 960, enter: 'right', delay: 3.6, v: 1 }, { type: 'grease', x: 0, y: 830, enter: 'right', delay: 5.2, v: 3 }] },
    { trigger: R(1250, 0, 4000, 2000), cam: [1080, 420], spawns: [{ type: 'spoke', x: 0, y: 820, enter: 'right', v: 3 }, { type: 'grease', x: 0, y: 960, enter: 'left', delay: 0.8, v: 2 }, { type: 'static', x: 0, y: 900, enter: 'right', delay: 2, v: 1 }, { type: 'spoke', x: 0, y: 960, enter: 'right', delay: 3.4, v: 1 }, { type: 'grease', x: 0, y: 780, enter: 'left', delay: 5, v: 0 }, { type: 'vixie', x: 0, y: 940, enter: 'right', delay: 6.6, v: 3 }] },
    { trigger: R(2250, 0, 4000, 2000), cam: [2021, 420], say: 'NO WAY OFF THIS ROAD!', spawns: [{ type: 'grease', x: 2700, y: 760, enter: 'door', v: 1 }, { type: 'spoke', x: 0, y: 900, enter: 'right', delay: 0.8, v: 0 }, { type: 'rivet', x: 0, y: 955, enter: 'left', delay: 2, v: 3 }, { type: 'spoke', x: 2700, y: 760, enter: 'door', delay: 3.4, v: 2 }, { type: 'grease', x: 0, y: 840, enter: 'right', delay: 5, v: 3 }] },
  ],
  exits: [
    { r: R(2600, 738, 2920, 784), to: 'clubhouse', spawn: [140, 860], mode: 'up', arrow: 'up', mark: [2760, 590], label: 'EXIT 9', face: 1, sound: 'door' },
  ],
});

// ---------------- JACKALS CLUBHOUSE (1536x1024 art at 1.15): bar, pool table, jukebox, garage door to the workshop on the right ----------------
room({
  id: 'clubhouse', stage: 4, name: 'JACKALS CLUBHOUSE', bg: 'clubhouse', scale: 1.15, w: 1766, h: 1178,
  floors: [R(0, 664, 1766, 960)], start: [140, 860],
  breaks: [{ x0: 0, x1: 483, y0: 300, y1: 560, kind: 'glass' }, { x0: 489, x1: 822, y0: 529, y1: 667, kind: 'wood' }, { x0: 868, x1: 1012, y0: 520, y1: 650, kind: 'metal' }, { x0: 1035, x1: 1196, y0: 397, y1: 656, kind: 'glass' }],
  props: [{ type: 'drum', x: 1300, y: 690, drop: 'chicken' }, { type: 'crate', x: 600, y: 930, drop: 'bat' }, { type: 'bin', x: 260, y: 700, drop: 'soda' }],
  waves: [
    { trigger: R(300, 0, 3000, 2000), cam: [40, 420], say: 'MEMBERS ONLY!', spawns: [{ type: 'grease', x: 0, y: 720, enter: 'right', v: 2 }, { type: 'spoke', x: 0, y: 900, enter: 'right', delay: 0.6, v: 1 }, { type: 'grease', x: 0, y: 800, enter: 'left', delay: 1.8, v: 3 }, { type: 'spoke', x: 1560, y: 680, enter: 'door', delay: 3, v: 3 }, { type: 'rivet', x: 0, y: 940, enter: 'right', delay: 4.4, v: 2 }] },
    { trigger: R(900, 0, 3000, 2000), cam: [806, 420], say: 'LAST ORDERS!', spawns: [{ type: 'spoke', x: 1560, y: 680, enter: 'door', v: 0 }, { type: 'grease', x: 0, y: 880, enter: 'right', delay: 0.8, v: 1 }, { type: 'strobe', x: 0, y: 760, enter: 'left', delay: 2, v: 2 }, { type: 'grease', x: 1560, y: 680, enter: 'door', delay: 3.4, v: 3 }, { type: 'spoke', x: 0, y: 940, enter: 'right', delay: 5, v: 2 }, { type: 'grease', x: 0, y: 820, enter: 'left', delay: 6.6, v: 0 }] },
  ],
  exits: [
    { r: R(1400, 658, 1730, 702), to: 'workshop', spawn: [160, 880], mode: 'up', arrow: 'up', mark: [1565, 520], label: 'WORKSHOP', face: 1, sound: 'door' },
  ],
});

// ---------------- THE WORKSHOP (1536x1024 art at 1.2): choppers on lifts, tyre racks, Torque's ROAD CAPTAIN office up the stairs on the right ----------------
room({
  id: 'workshop', stage: 4, name: 'THE WORKSHOP', bg: 'workshop', scale: 1.2, w: 1843, h: 1229,
  floors: [R(0, 728, 1843, 1030)], start: [160, 880],
  breaks: [{ x0: 414, x1: 750, y0: 468, y1: 728, kind: 'metal' }, { x0: 798, x1: 912, y0: 576, y1: 728, kind: 'metal' }, { x0: 966, x1: 1290, y0: 468, y1: 728, kind: 'metal' }],
  props: [{ type: 'drum', x: 300, y: 760, drop: 'burger' }, { type: 'crate', x: 1200, y: 1000, drop: 'pipe' }],
  waves: [
    { trigger: R(300, 0, 3000, 2000), cam: [0, 490], say: 'FRESH PARTS!', spawns: [{ type: 'grease', x: 0, y: 800, enter: 'right', v: 3 }, { type: 'spoke', x: 0, y: 960, enter: 'right', delay: 0.8, v: 2 }, { type: 'grease', x: 0, y: 880, enter: 'left', delay: 2.2, v: 1 }, { type: 'spoke', x: 0, y: 1000, enter: 'right', delay: 3.6, v: 0 }, { type: 'rivet', x: 0, y: 840, enter: 'left', delay: 5.2, v: 3 }] },
    { trigger: R(650, 0, 3000, 2000), cam: [883, 490], boss: true, spawns: [{ type: 'torque', x: 1700, y: 740, enter: 'door' }, { type: 'spoke', x: 0, y: 900, enter: 'left', delay: 12, v: 2 }, { type: 'grease', x: 0, y: 1000, enter: 'right', delay: 20, v: 1 }, { type: 'spoke', x: 0, y: 820, enter: 'left', delay: 28, v: 3 }, { type: 'grease', x: 0, y: 960, enter: 'right', delay: 36, v: 0 }] },
  ],
  exits: [],
});

// ================= STAGE 5: THE GREY LINE SUBWAY (Crane's tunnel crews, boss Switch) =================
// ---------------- TICKET HALL (1536x1024 art at 1.15): ticket booth, turnstiles, vending machine, stairs down to the TRAINS on the right ----------------
room({
  id: 'ticket', stage: 5, name: 'GREY LINE TICKET HALL', bg: 'ticket', scale: 1.15, w: 1766, h: 1178,
  floors: [R(0, 686, 1766, 930)], start: [140, 805],
  breaks: [{ x0: 109, x1: 454, y0: 236, y1: 679, kind: 'glass' }, { x0: 466, x1: 1075, y0: 500, y1: 679, kind: 'metal' }, { x0: 1104, x1: 1282, y0: 374, y1: 673, kind: 'glass' }],
  props: [{ type: 'bin', x: 300, y: 705, drop: 'soda' }, { type: 'phone', x: 1300, y: 697, drop: 'cash' }, { type: 'crate', x: 800, y: 891, drop: 'pipe' }],
  waves: [
    { trigger: R(300, 0, 3000, 2000), cam: [40, 390], say: 'LAST TRAIN TONIGHT', spawns: [{ type: 'rivet', x: 0, y: 743, enter: 'right', v: 1 }, { type: 'static', x: 0, y: 867, enter: 'right', delay: 0.6, v: 2 }, { type: 'spoke', x: 0, y: 805, enter: 'left', delay: 1.8, v: 3 }, { type: 'rivet', x: 1540, y: 697, enter: 'door', delay: 3, v: 0 }, { type: 'vixie', x: 0, y: 891, enter: 'right', delay: 4.4, v: 1 }] },
    { trigger: R(900, 0, 3000, 2000), cam: [806, 390], say: 'MIND THE GAP!', spawns: [{ type: 'static', x: 1540, y: 697, enter: 'door', v: 3 }, { type: 'grease', x: 0, y: 852, enter: 'right', delay: 0.8, v: 2 }, { type: 'rivet', x: 0, y: 743, enter: 'left', delay: 2, v: 3 }, { type: 'spoke', x: 1540, y: 697, enter: 'door', delay: 3.4, v: 1 }, { type: 'strobe', x: 0, y: 891, enter: 'right', delay: 5, v: 0 }, { type: 'rivet', x: 0, y: 790, enter: 'left', delay: 6.6, v: 2 }] },
  ],
  exits: [
    { r: R(1370, 680, 1710, 724), to: 'platform', spawn: [160, 860], mode: 'up', arrow: 'up', mark: [1540, 560], label: 'TRAINS', face: 1, sound: 'door' },
  ],
});

// ---------------- THE PLATFORM (1536x1024 art at 1.1): a graffiti train waits with its doors open; the DEPOT tunnel on the right ----------------
room({
  id: 'platform', stage: 5, name: 'GREY LINE PLATFORM', bg: 'platform', scale: 1.1, w: 1690, h: 1126,
  floors: [R(0, 778, 1690, 1010)], start: [160, 870],
  props: [{ type: 'bin', x: 600, y: 795, drop: 'burger' }, { type: 'crate', x: 1200, y: 967, drop: 'knife' }, { type: 'drum', x: 120, y: 795, drop: 'chicken' }],
  waves: [
    { trigger: R(300, 0, 3000, 2000), cam: [40, 470], say: 'ALL CHANGE!', spawns: [{ type: 'rivet', x: 415, y: 787, enter: 'door', v: 2 }, { type: 'static', x: 1028, y: 787, enter: 'door', delay: 0.5, v: 1 }, { type: 'spoke', x: 0, y: 915, enter: 'right', delay: 1.6, v: 3 }, { type: 'rivet', x: 1028, y: 787, enter: 'door', delay: 3, v: 0 }, { type: 'vixie', x: 0, y: 967, enter: 'left', delay: 4.4, v: 2 }, { type: 'grease', x: 415, y: 787, enter: 'door', delay: 6, v: 3 }] },
    { trigger: R(800, 0, 3000, 2000), cam: [730, 470], say: 'DOORS CLOSING!', spawns: [{ type: 'static', x: 1028, y: 787, enter: 'door', v: 0 }, { type: 'rivet', x: 0, y: 885, enter: 'right', delay: 0.8, v: 3 }, { type: 'strobe', x: 415, y: 787, enter: 'door', delay: 2, v: 2 }, { type: 'spoke', x: 0, y: 975, enter: 'left', delay: 3.4, v: 1 }, { type: 'rivet', x: 1028, y: 787, enter: 'door', delay: 5, v: 1 }, { type: 'static', x: 0, y: 840, enter: 'right', delay: 6.6, v: 2 }] },
  ],
  exits: [
    { r: R(1480, 772, 1680, 816), to: 'depot', spawn: [160, 920], mode: 'up', arrow: 'up', mark: [1580, 640], label: 'DEPOT', face: 1, sound: 'door' },
  ],
});

// ---------------- THE TRAIN DEPOT (1536x1024 art at 1.15): maintenance car on jacks, sparking breaker panel; Switch's arena ----------------
room({
  id: 'depot', stage: 5, name: 'GREY LINE DEPOT', bg: 'depot', scale: 1.15, w: 1766, h: 1178,
  floors: [R(0, 806, 1766, 1040)], start: [160, 914],
  breaks: [{ x0: 1087, x1: 1288, y0: 402, y1: 610, kind: 'metal' }, { x0: 69, x1: 150, y0: 598, y1: 736, kind: 'metal' }, { x0: 1430, x1: 1560, y0: 440, y1: 700, kind: 'wood' }],
  props: [{ type: 'drum', x: 420, y: 823, drop: 'chicken' }, { type: 'crate', x: 1300, y: 999, drop: 'burger' }],
  waves: [
    { trigger: R(300, 0, 3000, 2000), cam: [0, 500], say: 'END OF THE LINE!', spawns: [{ type: 'rivet', x: 0, y: 844, enter: 'right', v: 3 }, { type: 'grease', x: 0, y: 971, enter: 'right', delay: 0.8, v: 2 }, { type: 'static', x: 0, y: 907, enter: 'left', delay: 2, v: 1 }, { type: 'spoke', x: 0, y: 999, enter: 'right', delay: 3.4, v: 0 }, { type: 'rivet', x: 0, y: 872, enter: 'left', delay: 5, v: 2 }] },
    { trigger: R(650, 0, 3000, 2000), cam: [806, 500], boss: true, spawns: [{ type: 'switch', x: 1012, y: 815, enter: 'door' }, { type: 'rivet', x: 0, y: 907, enter: 'left', delay: 12, v: 2 }, { type: 'static', x: 0, y: 985, enter: 'right', delay: 20, v: 1 }, { type: 'spoke', x: 0, y: 858, enter: 'left', delay: 28, v: 3 }, { type: 'rivet', x: 0, y: 957, enter: 'right', delay: 36, v: 0 }] },
  ],
  exits: [],
});

// ================= STAGE 6: CRANE TOWER (Crane Holdings security, boss Ironside) =================
// ---------------- CRANE PLAZA (1536x1024 art at 1.2): gold crane fountain, limousine, the tower's revolving doors on the right ----------------
room({
  id: 'plaza', stage: 6, name: 'CRANE PLAZA', bg: 'plaza', scale: 1.2, bikes: true, w: 1843, h: 1229,
  floors: [R(0, 712, 1843, 950)], start: [150, 836],
  breaks: [{ x0: 624, x1: 1134, y0: 510, y1: 650, kind: 'metal' }],
  props: [{ type: 'bin', x: 380, y: 730, drop: 'soda' }, { type: 'crate', x: 1000, y: 927, drop: 'bat' }, { type: 'drum', x: 1400, y: 738, drop: 'cash' }],
  waves: [
    { trigger: R(300, 0, 3000, 2000), cam: [40, 410], say: 'PRIVATE PROPERTY!', spawns: [{ type: 'grease', x: 0, y: 761, enter: 'right', v: 3 }, { type: 'rivet', x: 0, y: 897, enter: 'right', delay: 0.6, v: 2 }, { type: 'strobe', x: 0, y: 821, enter: 'left', delay: 1.8, v: 1 }, { type: 'spoke', x: 0, y: 935, enter: 'right', delay: 3.2, v: 3 }, { type: 'vixie', x: 0, y: 791, enter: 'left', delay: 4.8, v: 0 }] },
    { trigger: R(900, 0, 3000, 2000), cam: [883, 410], say: 'MR CRANE SAYS NO VISITORS', spawns: [{ type: 'grease', x: 1600, y: 719, enter: 'door', v: 1 }, { type: 'static', x: 0, y: 882, enter: 'right', delay: 0.8, v: 3 }, { type: 'rivet', x: 1600, y: 719, enter: 'door', delay: 2, v: 2 }, { type: 'spoke', x: 0, y: 791, enter: 'left', delay: 3.4, v: 2 }, { type: 'grease', x: 1600, y: 719, enter: 'door', delay: 5, v: 0 }, { type: 'strobe', x: 0, y: 927, enter: 'right', delay: 6.6, v: 3 }] },
  ],
  exits: [
    { r: R(1480, 706, 1720, 750), to: 'atrium', spawn: [160, 820], mode: 'up', arrow: 'up', mark: [1600, 600], label: 'CRANE TOWER', face: 1, sound: 'door' },
  ],
});

// ---------------- CRANE TOWER LOBBY (atrium, 1536x1024 art at 1.15): gold reception desk, Victor's portrait, city model, lifts on the right ----------------
room({
  id: 'atrium', stage: 6, name: 'CRANE TOWER LOBBY', bg: 'atrium', scale: 1.15, w: 1766, h: 1178,
  floors: [R(0, 692, 1766, 940)], start: [140, 820],
  breaks: [{ x0: 980, x1: 1280, y0: 400, y1: 672, kind: 'glass' }, { x0: 430, x1: 650, y0: 400, y1: 480, kind: 'glass' }],
  props: [{ type: 'bin', x: 900, y: 708, drop: 'chicken' }, { type: 'crate', x: 520, y: 900, drop: 'pipe' }, { type: 'drum', x: 1340, y: 890, drop: 'gold' }],
  waves: [
    { trigger: R(300, 0, 3000, 2000), cam: [60, 400], say: 'SECURITY TO THE LOBBY!', spawns: [{ type: 'rivet', x: 0, y: 730, enter: 'right', v: 1 }, { type: 'grease', x: 0, y: 840, enter: 'right', delay: 0.6, v: 2 }, { type: 'static', x: 0, y: 900, enter: 'left', delay: 1.8, v: 3 }, { type: 'spoke', x: 0, y: 780, enter: 'right', delay: 3.2, v: 0 }, { type: 'vixie', x: 0, y: 870, enter: 'left', delay: 4.8, v: 1 }] },
    { trigger: R(900, 0, 3000, 2000), cam: [806, 400], say: 'THE LIFTS ARE OFF LIMITS', spawns: [{ type: 'grease', x: 1545, y: 700, enter: 'door', v: 1 }, { type: 'strobe', x: 0, y: 830, enter: 'right', delay: 0.8, v: 3 }, { type: 'rivet', x: 1545, y: 700, enter: 'door', delay: 2, v: 0 }, { type: 'spoke', x: 0, y: 890, enter: 'left', delay: 3.4, v: 2 }, { type: 'static', x: 0, y: 760, enter: 'right', delay: 5, v: 2 }, { type: 'grease', x: 1545, y: 700, enter: 'door', delay: 6.6, v: 0 }] },
  ],
  exits: [
    { r: R(1450, 686, 1640, 730), to: 'site', spawn: [160, 840], mode: 'up', arrow: 'up', mark: [1545, 520], label: 'FLOOR 40', face: 1, sound: 'door' },
  ],
});

// ---------------- FLOOR 40 (site, 1536x1024 art at 1.2): bare concrete, red girders, scissor lift, the PENTHOUSE lift on the right; boss Ironside ----------------
room({
  id: 'site', stage: 6, name: 'FLOOR 40', bg: 'site', scale: 1.2, w: 1843, h: 1229,
  floors: [R(0, 716, 1843, 930)], start: [160, 840],
  breaks: [{ x0: 410, x1: 680, y0: 400, y1: 690, kind: 'metal' }, { x0: 900, x1: 1260, y0: 600, y1: 700, kind: 'metal' }],
  props: [{ type: 'drum', x: 300, y: 731, drop: 'burger' }, { type: 'crate', x: 760, y: 913, drop: 'pipe' }, { type: 'drum', x: 1300, y: 735, drop: 'chicken' }, { type: 'crate', x: 1500, y: 905, drop: 'cash' }],
  waves: [
    { trigger: R(300, 0, 3000, 2000), cam: [40, 390], say: 'HARD HATS ONLY!', spawns: [{ type: 'rivet', x: 0, y: 748, enter: 'right', v: 3 }, { type: 'grease', x: 0, y: 864, enter: 'right', delay: 0.8, v: 2 }, { type: 'spoke', x: 0, y: 806, enter: 'left', delay: 2, v: 1 }, { type: 'static', x: 0, y: 913, enter: 'right', delay: 3.4, v: 0 }, { type: 'rivet', x: 0, y: 781, enter: 'left', delay: 5, v: 2 }] },
    { trigger: R(650, 0, 3000, 2000), cam: [883, 390], boss: true, spawns: [{ type: 'ironside', x: 1670, y: 723, enter: 'door' }, { type: 'grease', x: 0, y: 814, enter: 'left', delay: 12, v: 2 }, { type: 'rivet', x: 0, y: 905, enter: 'right', delay: 20, v: 1 }, { type: 'spoke', x: 0, y: 772, enter: 'left', delay: 28, v: 3 }, { type: 'static', x: 0, y: 864, enter: 'right', delay: 36, v: 0 }] },
  ],
  exits: [],
});

// ================= STAGE 7: THE PENTHOUSE (Victor Crane 'The Landlord') =================
// ---------------- THE PENTHOUSE (1536x1024 art at 1.15): white sofas, open safe of deeds, the city map, gold stairs up to the ROOF on the right ----------------
room({
  id: 'penthouse', stage: 7, name: 'THE PENTHOUSE', bg: 'penthouse', scale: 1.15, w: 1766, h: 1178,
  floors: [R(0, 672, 1766, 930)], start: [140, 820],
  breaks: [{ x0: 440, x1: 720, y0: 580, y1: 670, kind: 'glass' }, { x0: 1090, x1: 1240, y0: 510, y1: 680, kind: 'glass' }],
  props: [{ type: 'drum', x: 330, y: 690, drop: 'chicken' }, { type: 'crate', x: 800, y: 900, drop: 'bat' }, { type: 'bin', x: 1400, y: 690, drop: 'gold' }],
  waves: [
    { trigger: R(300, 0, 3000, 2000), cam: [60, 390], say: "MR CRANE IS NOT TO BE DISTURBED!", spawns: [{ type: 'grease', x: 0, y: 720, enter: 'right', v: 3 }, { type: 'vixie', x: 0, y: 850, enter: 'right', delay: 0.6, v: 2 }, { type: 'rivet', x: 0, y: 900, enter: 'left', delay: 1.6, v: 1 }, { type: 'strobe', x: 0, y: 770, enter: 'right', delay: 3, v: 0 }, { type: 'spoke', x: 0, y: 880, enter: 'left', delay: 4.4, v: 3 }, { type: 'static', x: 0, y: 740, enter: 'right', delay: 5.8, v: 2 }] },
    { trigger: R(900, 0, 3000, 2000), cam: [806, 390], say: 'LAST LINE! HOLD THE STAIRS!', spawns: [{ type: 'rivet', x: 1640, y: 680, enter: 'door', v: 1 }, { type: 'grease', x: 0, y: 820, enter: 'right', delay: 0.8, v: 3 }, { type: 'spoke', x: 1640, y: 680, enter: 'door', delay: 2, v: 0 }, { type: 'vixie', x: 0, y: 900, enter: 'left', delay: 3.4, v: 2 }, { type: 'strobe', x: 0, y: 760, enter: 'right', delay: 5, v: 1 }, { type: 'static', x: 1640, y: 680, enter: 'door', delay: 6.6, v: 3 }] },
  ],
  exits: [
    { r: R(1520, 666, 1740, 710), to: 'helipad', spawn: [260, 830], mode: 'up', arrow: 'up', mark: [1640, 480], label: 'ROOF', face: 1, sound: 'door' },
  ],
});

// ---------------- THE HELIPAD (1536x1024 art at 1.3): roof deck, Crane's helicopter, the CRANE TOWER sign; final boss Victor Crane ----------------
room({
  id: 'helipad', stage: 7, name: 'THE HELIPAD', bg: 'helipad', scale: 1.3, w: 1997, h: 1331,
  floors: [R(0, 684, 1997, 940)], start: [260, 830],
  breaks: [{ x0: 470, x1: 830, y0: 470, y1: 640, kind: 'metal' }],
  props: [{ type: 'drum', x: 620, y: 697, drop: 'chicken' }, { type: 'crate', x: 1000, y: 924, drop: 'pipe' }, { type: 'drum', x: 1880, y: 713, drop: 'burger' }],
  waves: [
    { trigger: R(300, 0, 3000, 2000), cam: [40, 400], say: 'THE CHOPPER IS FOR MR CRANE ONLY!', spawns: [{ type: 'rivet', x: 0, y: 713, enter: 'right', v: 3 }, { type: 'grease', x: 0, y: 859, enter: 'right', delay: 0.6, v: 2 }, { type: 'vixie', x: 0, y: 794, enter: 'left', delay: 1.8, v: 1 }, { type: 'spoke', x: 0, y: 924, enter: 'right', delay: 3.2, v: 0 }, { type: 'strobe', x: 0, y: 746, enter: 'left', delay: 4.6, v: 3 }, { type: 'static', x: 0, y: 891, enter: 'right', delay: 6, v: 2 }] },
    { trigger: R(700, 0, 3000, 2000), cam: [1037, 400], boss: true, spawns: [{ type: 'victor', x: 1480, y: 697, enter: 'door' }, { type: 'grease', x: 0, y: 827, enter: 'left', delay: 14, v: 2 }, { type: 'rivet', x: 0, y: 908, enter: 'right', delay: 24, v: 1 }, { type: 'vixie', x: 0, y: 762, enter: 'left', delay: 34, v: 3 }, { type: 'spoke', x: 0, y: 875, enter: 'right', delay: 44, v: 0 }] },
  ],
  exits: [],
});
