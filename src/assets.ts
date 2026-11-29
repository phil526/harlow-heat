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
import bgQuay from '../assets/bg/quay.jpg';
import bgWarehouse from '../assets/bg/warehouse.jpg';
import bgStacks from '../assets/bg/stacks.jpg';
import bgCrane from '../assets/bg/crane.jpg';
import bgShip from '../assets/bg/ship.jpg';
import bgCold from '../assets/bg/coldstore.jpg';

export const ART = {
  atlas: {} as Record<string, Atlas>,
  bg: {} as Record<string, HTMLImageElement>,
  faces: null as unknown as HTMLImageElement, faceRects: {} as Record<string, number[]>,
  keyart: null as unknown as HTMLImageElement,
  propFrame: {} as Record<string, number>,
  bigFrame: {} as Record<string, number>,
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
  const sheets: [string, string, any][] = [['fgprops', fgPng, fgJ], ['breakables', bigPng, bigJ], ['brick', brickPng, brickJ], ['kat', katPng, katJ], ['rivet', rivetPng, rivetJ], ['strobe', strobePng, strobeJ], ['spoke', spokePng, spokeJ], ['bulkhead', bulkPng, bulkJ], ['props', propsPng, propsJ], ['bike_kat', bikeKatPng, bikeKatJ], ['bike_brick', bikeBrickPng, bikeBrickJ], ['rivals', rivalsPng, rivalsJ], ['traffic', trafficPng, trafficJ], ['road', roadPng, roadJ], ['weapons', weaponsPng, weaponsJ]];
  const bgs: [string, string][] = [['street', bgStreet], ['diner', bgDiner], ['alley', bgAlley], ['roof', bgRoof], ['cinema', bgCinema], ['basement', bgBasement], ['skyline', bgSkyline], ['quay', bgQuay], ['warehouse', bgWarehouse], ['stacks', bgStacks], ['crane', bgCrane], ['ship', bgShip], ['coldstore', bgCold]];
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
}
