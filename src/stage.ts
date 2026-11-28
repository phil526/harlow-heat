// Stage 1 layout: Kessler Avenue. Coordinates are world pixels (background image pixels × room.scale).
// sk: a floor that slopes up to the left (y0/y1 hold at x1 and shift by sk per pixel to the left), e.g. a curved balcony seen at an angle
export interface Rect { x0: number; y0: number; x1: number; y1: number; ladder?: boolean; sx?: [number, number]; sk?: number }
export interface Spawn { type: string; x: number; y: number; delay?: number; enter?: 'left' | 'right' | 'drop' | 'door' | 'here'; v?: number }
export interface Wave { trigger: Rect; cam?: [number, number]; spawns: Spawn[]; say?: string; boss?: boolean }
export interface Exit { r: Rect; to: string; spawn: [number, number]; spawnDX?: number; mode: 'walk' | 'up' | 'down'; label?: string; arrow?: 'up' | 'down' | 'left' | 'right'; mark?: [number, number]; always?: boolean; afterWave?: number; hidden?: boolean; face?: number; sound?: string; fall?: boolean }
// step-by-step route up a tall room: when the next goal is higher up, the hint points at the next flight of stairs / ladder
// for whichever level you are on. ladder = you are on stairs or a ladder; stair = draw glowing steps from foot to top.
export interface Guide { y0: number; y1: number; ladder?: boolean; x: number; y: number; text: string; stair?: [number, number, number, number] }
export interface PropDef { type: 'crate' | 'bin' | 'drum' | 'wall'; x: number; y: number; drop?: string }
export interface Room { id: string; name: string; bg: string; fg?: string; scale: number; w: number; h: number; floors: Rect[]; waves: Wave[]; exits: Exit[]; props: PropDef[]; start: [number, number]; noTimer?: boolean; guide?: Guide[]; breaks?: { x0: number; x1: number; y0: number; y1: number; kind: 'glass' | 'wood' }[] }

const R = (x0: number, y0: number, x1: number, y1: number, ladder = false): Rect => ({ x0, y0, x1, y1, ladder });
// stairs from (xb, yb) at the bottom to (xt, yt) at the top
const ST = (xb: number, yb: number, xt: number, yt: number): Rect => ({ x0: Math.min(xb, xt) - 26, y0: yt, x1: Math.max(xb, xt) + 26, y1: yb, ladder: true, sx: [xb, xt] });

export const STAGE: { start: string; rooms: Record<string, Room> } = { start: 'street', rooms: {} };

function room(r: Room) { STAGE.rooms[r.id] = r; }

// (filled in once the backgrounds are in; see bottom of file)
export function defineRooms(dims: Record<string, [number, number]>) {
  void dims; void R; void room;
}


// ---------------- KESSLER AVENUE (street, 2172x724 art at 1.25) ----------------
room({
  id: 'street', name: 'KESSLER AVENUE', bg: 'street', scale: 1.25, w: 2715, h: 905,
  floors: [R(0, 668, 2222, 898)], start: [150, 770],
  // knock a thug into these at speed and they smash (phone box, pawn shop and diner windows, laundromat)
  breaks: [{ x0: 195, x1: 310, y0: 440, y1: 650, kind: 'glass' }, { x0: 330, x1: 470, y0: 470, y1: 610, kind: 'glass' }, { x0: 590, x1: 700, y0: 470, y1: 610, kind: 'glass' },
    { x0: 935, x1: 1080, y0: 480, y1: 645, kind: 'glass' }, { x0: 1210, x1: 1355, y0: 480, y1: 645, kind: 'glass' }, { x0: 1810, x1: 2050, y0: 455, y1: 640, kind: 'glass' }],
  props: [{ type: 'crate', x: 380, y: 720, drop: 'burger' }, { type: 'bin', x: 1010, y: 690, drop: 'soda' }, { type: 'crate', x: 1600, y: 860, drop: 'pipe' }, { type: 'drum', x: 2120, y: 700, drop: 'chicken' }],
  waves: [
    { trigger: R(330, 0, 3000, 2000), cam: [120, 365], spawns: [{ type: 'rivet', x: 0, y: 740, enter: 'right' }, { type: 'rivet', x: 0, y: 820, enter: 'left', delay: 0.8, v: 1 }, { type: 'strobe', x: 0, y: 860, enter: 'right', delay: 2.5 }] },
    { trigger: R(1150, 0, 3000, 2000), cam: [880, 365], spawns: [{ type: 'spoke', x: 0, y: 760, enter: 'right' }, { type: 'rivet', x: 0, y: 840, enter: 'left', delay: 1, v: 2 }, { type: 'vixie', x: 0, y: 700, enter: 'right', delay: 2.5, v: 1 }, { type: 'rivet', x: 0, y: 880, enter: 'right', delay: 4 }] },
    { trigger: R(1700, 0, 3000, 2000), cam: [1755, 365], say: 'ROAD BLOCKED!', spawns: [{ type: 'spoke', x: 0, y: 740, enter: 'left', v: 1 }, { type: 'strobe', x: 0, y: 850, enter: 'left', delay: 1 }, { type: 'rivet', x: 0, y: 800, enter: 'left', delay: 2.5, v: 3 }, { type: 'static', x: 0, y: 880, enter: 'left', delay: 8 }] },
  ],
  exits: [
    { r: R(470, 664, 585, 705), to: 'basement', spawn: [180, 640], mode: 'up', arrow: 'up', mark: [527, 585], label: 'PAWN SHOP', always: true, sound: 'door' },
    { r: R(760, 664, 885, 700), to: 'alley', spawn: [110, 1440], mode: 'up', arrow: 'up', mark: [822, 620], label: 'ALLEY', face: 1, afterWave: 0 },
    { r: R(1085, 664, 1210, 705), to: 'diner', spawn: [150, 560], mode: 'up', arrow: 'up', mark: [1147, 585], label: "DOT'S DINER", face: 1, afterWave: 0 },
  ],
});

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
    { r: R(0, 448, 120, 520), to: 'street', spawn: [1147, 715], mode: 'up', arrow: 'up', mark: [75, 330], label: 'STREET', always: true, face: 1 },
    { r: R(1180, 448, 1320, 510), to: 'alley', spawn: [925, 1400], spawnDX: -70, mode: 'up', arrow: 'up', mark: [1256, 330], label: 'KITCHEN', face: -1 },
  ],
});

// ---------------- PAWN SHOP BASEMENT (1672x941 art at 0.75): optional side room, down the stairs ----------------
room({
  id: 'basement', name: 'PAWN SHOP BASEMENT', bg: 'basement', scale: 0.75, w: 1254, h: 706,
  floors: [R(30, 482, 1240, 700), R(95, 186, 215, 490, true)], start: [150, 200],
  props: [{ type: 'crate', x: 1080, y: 520, drop: 'gold' }, { type: 'crate', x: 1160, y: 600, drop: 'cash' }, { type: 'drum', x: 520, y: 500, drop: 'chicken' }, { type: 'bin', x: 760, y: 660, drop: 'pipe' }, { type: 'wall', x: 360, y: 488, drop: '1up' }],
  waves: [
    { trigger: R(250, 470, 3000, 2000), cam: [150, 166], say: 'STOLEN GOODS!', spawns: [{ type: 'rivet', x: 0, y: 560, enter: 'right', v: 3 }, { type: 'spoke', x: 0, y: 640, enter: 'right', delay: 0.8, v: 3 }, { type: 'rivet', x: 0, y: 520, enter: 'right', delay: 2.4, v: 1 }] },
  ],
  exits: [
    { r: R(60, 180, 225, 214), to: 'street', spawn: [527, 715], mode: 'up', arrow: 'up', mark: [150, 110], label: 'BACK UP', always: true, face: 1 },
  ],
});

// ---------------- BACK ALLEY (1024x1536 art at 1.0): tall room, two fire-escape landings, ladder to the roof ----------------
room({
  id: 'alley', name: 'BACK ALLEY', bg: 'alley', scale: 1, w: 1024, h: 1536,
  floors: [
    R(0, 1360, 1024, 1530),            // wet alley floor
    ST(40, 1366, 335, 904),            // lower stairs
    R(110, 888, 955, 920),             // second-floor landing
    ST(565, 906, 890, 546),            // upper stairs
    R(110, 530, 955, 560),             // third-floor landing
    R(818, 172, 868, 552, true),       // ladder to the roof
  ],
  guide: [
    { y0: 150, y1: 530, ladder: true, x: 843, y: 180, text: 'KEEP CLIMBING TO THE ROOF' },
    { y0: 560, y1: 900, ladder: true, x: 890, y: 548, text: 'KEEP GOING UP THE STAIRS', stair: [565, 906, 890, 546] },
    { y0: 900, y1: 1370, ladder: true, x: 335, y: 904, text: 'KEEP GOING UP THE STAIRS', stair: [40, 1366, 335, 904] },
    { y0: 515, y1: 575, x: 843, y: 550, text: 'LADDER TO THE ROOF: STAND ON IT, PRESS UP' },
    { y0: 870, y1: 930, x: 580, y: 904, text: 'NEXT STAIRS ON THE RIGHT: WALK ONTO THEM', stair: [565, 906, 890, 546] },
    { y0: 1340, y1: 1540, x: 52, y: 1368, text: 'FIRE ESCAPE, TOP LEFT: WALK UP THE STAIRS', stair: [40, 1366, 335, 904] },
  ],
  start: [110, 1440],
  props: [{ type: 'bin', x: 340, y: 1395, drop: 'soda' }, { type: 'crate', x: 700, y: 1420, drop: 'pipe' }, { type: 'crate', x: 250, y: 904, drop: 'chicken' }, { type: 'drum', x: 420, y: 545, drop: 'cash' }],
  waves: [
    { trigger: R(220, 1340, 1100, 1600), cam: [32, 996], spawns: [{ type: 'rivet', x: 620, y: 1430, enter: 'drop' }, { type: 'strobe', x: 0, y: 1470, enter: 'right', delay: 1.2, v: 1 }, { type: 'rivet', x: 0, y: 1400, enter: 'left', delay: 2.6, v: 2 }] },
    { trigger: R(0, 880, 1024, 925), cam: [32, 538], say: 'WATCH YOUR STEP!', spawns: [{ type: 'spoke', x: 720, y: 904, enter: 'drop', v: 1 }, { type: 'rivet', x: 470, y: 900, enter: 'drop', delay: 1.4, v: 3 }, { type: 'rivet', x: 850, y: 908, enter: 'drop', delay: 3 }] },
    { trigger: R(0, 522, 1024, 565), cam: [32, 178], spawns: [{ type: 'vixie', x: 300, y: 545, enter: 'drop', v: 2 }, { type: 'spoke', x: 640, y: 545, enter: 'drop', delay: 1, v: 3 }, { type: 'rivet', x: 200, y: 548, enter: 'drop', delay: 2.8, v: 1 }] },
  ],
  exits: [
    { r: R(0, 1388, 30, 1530), to: 'street', spawn: [822, 715], mode: 'walk', arrow: 'left', mark: [60, 1330], label: 'STREET', always: true, face: 1 },
    { r: R(860, 1355, 990, 1386), to: 'diner', spawn: [1250, 520], mode: 'up', arrow: 'up', mark: [925, 1160], label: 'KITCHEN', always: true, face: -1, sound: 'door' },
    { r: R(805, 160, 880, 205), to: 'roof', spawn: [300, 700], mode: 'up', arrow: 'up', mark: [843, 120], label: 'ROOF', sound: 'climb' },
  ],
});

// ---------------- ROOFTOPS (2172x724 art at 1.25): run across to the cinema skylight ----------------
room({
  id: 'roof', name: 'ROOFTOPS', bg: 'roof', scale: 1.25, w: 2715, h: 905,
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
    ST(447, 652, 650, 378),            // stairs up to the balcony (down the middle of the steps)
    R(636, 360, 800, 392),             // stair landing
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
