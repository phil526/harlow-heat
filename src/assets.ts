import { Atlas, loadImage, tintAtlas, mergeAtlas } from './sprites';
import { EXTRAS, COMIC, PAGES, SHEETS } from './extras';
import { OUTFITS } from './defs';
import brickPng from '../assets/sprites/brick.png';
import brickJ from '../assets/sprites/brick.json';
import katPng from '../assets/sprites/kat.png';
import katJ from '../assets/sprites/kat.json';
import rivetPng from '../assets/sprites/rivet.png';
import rivetJ from '../assets/sprites/rivet.json';
import strobePng from '../assets/sprites/strobe.png';
import strobeJ from '../assets/sprites/strobe.json';
import spokePng from '../assets/sprites/spoke.png';
import spokeJ from '../assets/sprites/spoke.json';
import bulkPng from '../assets/sprites/bulkhead.png';
import bulkJ from '../assets/sprites/bulkhead.json';
import propsPng from '../assets/sprites/props.png';
import propsJ from '../assets/sprites/props.json';
import bikeKatPng from '../assets/sprites/bike_kat.png';
import bikeKatJ from '../assets/sprites/bike_kat.json';
import bikeBrickPng from '../assets/sprites/bike_brick.png';
import bikeBrickJ from '../assets/sprites/bike_brick.json';
import rivalsPng from '../assets/sprites/rivals.png';
import rivalsJ from '../assets/sprites/rivals.json';
import trafficPng from '../assets/sprites/traffic.png';
import trafficJ from '../assets/sprites/traffic.json';
import roadPng from '../assets/sprites/road.png';
import roadJ from '../assets/sprites/road.json';
import weaponsPng from '../assets/sprites/weapons.png';
import fgPng from '../assets/sprites/fgprops.png';
import fgJ from '../assets/sprites/fgprops.json';
import bigPng from '../assets/sprites/breakables.png';
import bigJ from '../assets/sprites/breakables.json';
import motoPng from '../assets/sprites/moto.png';
import motoJ from '../assets/sprites/moto.json';
import damagePng from '../assets/sprites/damage.png';
import damageJ from '../assets/sprites/damage.json';
import firefxPng from '../assets/sprites/firefx.png';
import firefxJ from '../assets/sprites/firefx.json';
import weaponsJ from '../assets/sprites/weapons.json';
import faces from '../assets/ui/faces.png';
import facesJ from '../assets/ui/faces.json';
import keyart from '../assets/ui/keyart.jpg';
import bgStreet from '../assets/bg/street.jpg';
import bgDiner from '../assets/bg/diner.jpg';
import bgAlley from '../assets/bg/alley.jpg';
import bgRoof from '../assets/bg/roof.jpg';
import bgCinema from '../assets/bg/cinema.jpg';
import bgBasement from '../assets/bg/basement.jpg';
import bgSkyline from '../assets/bg/skyline.jpg';
import bgQuay from '../assets/ext/bg/quay.jpg';
import bgWarehouse from '../assets/ext/bg/warehouse.jpg';
import bgStacks from '../assets/ext/bg/stacks.jpg';
import bgCrane from '../assets/ext/bg/crane.jpg';
import bgShip from '../assets/ext/bg/ship.jpg';
import bgCold from '../assets/ext/bg/coldstore.jpg';
import bgPalace from '../assets/ext/bg/palace.jpg';
import bgLobby from '../assets/ext/bg/lobby.jpg';
import bgRink from '../assets/ext/bg/rink.jpg';
import bgOverpass from '../assets/ext/bg/overpass.jpg';
import bgClubhouse from '../assets/ext/bg/clubhouse.jpg';
import bgWorkshop from '../assets/ext/bg/workshop.jpg';
import bgTicket from '../assets/ext/bg/ticket.jpg';
import bgPlatform from '../assets/ext/bg/platform.jpg';
import bgDepot from '../assets/ext/bg/depot.jpg';
import bgPlaza from '../assets/ext/bg/plaza.jpg';
import bgAtrium from '../assets/ext/bg/atrium.jpg';
import bgSite from '../assets/ext/bg/site.jpg';
import bgPenthouse from '../assets/ext/bg/penthouse.jpg';
import bgHelipad from '../assets/ext/bg/helipad.jpg';
import endingImg from '../assets/ext/bg/ending.jpg';
// stage 3
import haloPng from '../assets/ext/sprites/halo.png';
import torquePng from '../assets/ext/sprites/torque.png';
import torqueJ from '../assets/ext/sprites/torque.json';
import switchPng from '../assets/ext/sprites/switch.png';
import switchJ from '../assets/ext/sprites/switch.json';
import ironsidePng from '../assets/ext/sprites/ironside.png';
import ironsideJ from '../assets/ext/sprites/ironside.json';
import victorPng from '../assets/ext/sprites/victor.png';
import victorJ from '../assets/ext/sprites/victor.json';
import haloJ from '../assets/ext/sprites/halo.json';

export const ART = {
  atlas: {} as Record<string, Atlas>,
  bg: {} as Record<string, HTMLImageElement>,
  faces: null as unknown as HTMLImageElement, faceRects: {} as Record<string, number[]>,
  keyart: null as unknown as HTMLImageElement,
  propFrame: {} as Record<string, number>,
  bigFrame: {} as Record<string, number>,
  motoFrame: {} as Record<string, number>,
  // where each extra sheet's frames start in a character's merged atlas, e.g. ART.at.kat.kat_ix
  at: {} as Record<string, Record<string, number>>,
  variants: {} as Record<string, Atlas>,
  comic: null as HTMLImageElement | null, pages: {} as Record<string, HTMLImageElement>,
  heroAtlas(id: string, outfit: number): Atlas {
    if (!outfit) return ART.atlas[id];
    const k = 'h' + id + outfit; const v = OUTFITS[outfit].v;
    if (!ART.variants[k]) ART.variants[k] = tintAtlas(ART.atlas[id], v[0], v[1], v[2], skinKeep);
    return ART.variants[k];
  },
  enemyAtlas(id: string, v: number): Atlas {
    if (!v) return ART.atlas[id];
    const k = id + v; if (!ART.variants[k]) ART.variants[k] = tintAtlas(ART.atlas[id], VARIANT[v][0], VARIANT[v][1], VARIANT[v][2], skinKeep);
    return ART.variants[k];
  },
};
// colour variants for thugs: [hue shift, saturation, brightness]
// 4 = elite: near-black outfit (skin kept); the gold edge is drawn in game.ts
const VARIANT: number[][] = [[0, 1, 1], [140, 1, 0.95], [220, 1.1, 1], [300, 0.9, 0.85], [20, 0.35, 0.5]];
const skinKeep = (h: number, s: number, l: number) => h > 4 && h < 46 && l > 0.15 && l < 0.92 && s > 0.2;

export async function loadAll(progress: (f: number) => void) {
  const sheets: [string, string, any][] = [['fgprops', fgPng, fgJ], ['breakables', bigPng, bigJ], ['moto', motoPng, motoJ], ['damage', damagePng, damageJ], ['firefx', firefxPng, firefxJ], ['brick', brickPng, brickJ], ['kat', katPng, katJ], ['rivet', rivetPng, rivetJ], ['strobe', strobePng, strobeJ], ['spoke', spokePng, spokeJ], ['bulkhead', bulkPng, bulkJ], ['props', propsPng, propsJ], ['bike_kat', bikeKatPng, bikeKatJ], ['bike_brick', bikeBrickPng, bikeBrickJ], ['rivals', rivalsPng, rivalsJ], ['traffic', trafficPng, trafficJ], ['road', roadPng, roadJ], ['weapons', weaponsPng, weaponsJ]];
  const bgs: [string, string][] = [['street', bgStreet], ['diner', bgDiner], ['alley', bgAlley], ['roof', bgRoof], ['cinema', bgCinema], ['basement', bgBasement], ['skyline', bgSkyline]];
  const total = sheets.length + bgs.length + 2; let done = 0; const tick = () => progress(++done / total);
  await Promise.all([
    ...sheets.map(async ([k, src, j]) => { ART.atlas[k] = { img: await loadImage(src), frames: j.frames }; if (j.names) (ART.atlas[k] as any).names = j.names; tick(); }),
    ...bgs.map(async ([k, src]) => { ART.bg[k] = await loadImage(src); tick(); }),
    (async () => { ART.faces = await loadImage(faces); ART.faceRects = facesJ as any; tick(); })(),
    (async () => { ART.keyart = await loadImage(keyart); tick(); })(),
    ...Object.values(EXTRAS).flat().map(async (e) => { (e as any).img = await loadImage(e[0]); }),
  ]);
  for (const [k, list] of Object.entries(EXTRAS)) {
    const sheets = list.map((e) => ({ img: (e as any).img, frames: e[1].frames }));
    { let n = ART.atlas[k] ? ART.atlas[k].frames.length : 0; const m: Record<string, number> = {}; (SHEETS[k] || []).forEach((nm, i) => { m[nm] = n; n += sheets[i].frames.length; }); ART.at[k] = m; }
    ART.atlas[k] = ART.atlas[k] ? mergeAtlas(ART.atlas[k], sheets) : sheets.length > 1 ? mergeAtlas(sheets[0], sheets.slice(1)) : sheets[0];
  }
  if (COMIC) ART.comic = await loadImage(COMIC);
  await Promise.all(Object.entries(PAGES).map(async ([k, src]) => { ART.pages[k] = await loadImage(src); }));
  (propsJ as any).names.forEach((n: string, i: number) => (ART.propFrame[n] = i));
  ((bigJ as any).names || []).forEach((n: string, i: number) => (ART.bigFrame[n] = i));
  ((motoJ as any).names || []).forEach((n: string, i: number) => (ART.motoFrame[n] = i));
}

// ---- stage packs: the big art for stages 2+ is published next to the page (ext/) and fetched when the stage starts ----
type Pack = { bgs: [string, string][]; sheets: [string, [string, any][], string[]?][] };
export const PACKS: Record<number, Pack> = {
  2: { bgs: [['quay', bgQuay], ['warehouse', bgWarehouse], ['stacks', bgStacks], ['crane', bgCrane], ['ship', bgShip], ['coldstore', bgCold]], sheets: [] },
  3: { bgs: [['palace', bgPalace], ['lobby', bgLobby], ['rink', bgRink]], sheets: [['halo', [[haloPng, haloJ]], ['halo']]] },
  4: { bgs: [['overpass', bgOverpass], ['clubhouse', bgClubhouse], ['workshop', bgWorkshop]], sheets: [['torque', [[torquePng, torqueJ]], ['torque']]] },
  5: { bgs: [['ticket', bgTicket], ['platform', bgPlatform], ['depot', bgDepot]], sheets: [['switch', [[switchPng, switchJ]], ['switch']]] },
  6: { bgs: [['plaza', bgPlaza], ['atrium', bgAtrium], ['site', bgSite]], sheets: [['ironside', [[ironsidePng, ironsideJ]], ['ironside']]] },
  7: { bgs: [['penthouse', bgPenthouse], ['helipad', bgHelipad], ['ending', endingImg]], sheets: [['victor', [[victorPng, victorJ]], ['victor']]] },
};
const packP: Record<number, Promise<void> | undefined> = {}, packDone: Record<number, boolean> = {};
export const stageLoaded = (n: number) => !PACKS[n] || !!packDone[n];
// sheets: [atlas key, [[png url, json], ...more sheets merged after it], sheet names for ART.at]
export function needStage(n: number, progress?: (f: number) => void): Promise<void> {
  const p = PACKS[n]; if (!p || packDone[n]) return Promise.resolve();
  if (packP[n]) return packP[n]!;
  const total = p.bgs.length + p.sheets.reduce((a, s) => a + s[1].length, 0); let done = 0; const tick = () => progress?.(++done / total);
  const job = (async () => {
    const bgs = await Promise.all(p.bgs.map(async ([k, src]) => { const im = await loadImage(src); tick(); return [k, im] as const; }));
    const sheets = await Promise.all(p.sheets.map(async ([k, list, names]) => {
      const parts = await Promise.all(list.map(async ([src, j]) => { const im = await loadImage(src); tick(); return { img: im, frames: j.frames, names: j.names } as Atlas & { names?: string[] }; }));
      return [k, parts, names] as const;
    }));
    for (const [k, im] of bgs) ART.bg[k] = im;
    for (const [k, parts, names] of sheets) {
      let n0 = 0; const m: Record<string, number> = {}; (names || []).forEach((nm, i) => { m[nm] = n0; n0 += parts[i].frames.length; }); ART.at[k] = m;
      ART.atlas[k] = parts.length > 1 ? mergeAtlas(parts[0], parts.slice(1)) : parts[0];
      if (parts[0].names) (ART.atlas[k] as any).names = parts[0].names;
    }
    packDone[n] = true;
  })();
  packP[n] = job; job.catch(() => { packP[n] = undefined; });
  return job;
}
