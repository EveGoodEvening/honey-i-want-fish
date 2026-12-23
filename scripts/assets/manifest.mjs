// Every shipped 3D asset: source, target budget, real-world size (metres).
const fish = (length, o = {}) => ({ dir: 'fish', orient: 'fish', length, lods: [5000, 1200, 260], tile: 1024, rough: 0.42, skip: (p) => p.getIndices()?.getCount() === 36, ...o });
export const MANIFEST = {
  redseabream: fish(0.62), crimsonbream: fish(0.4), sevenband: fish(1.05), hkgrouper: fish(0.5), redgrouper: fish(0.45),
  bluefin: fish(2.1), amberjack: fish(1.15), knifejaw: fish(0.55), mackerel: fish(0.4), sardine: fish(0.2, { lods: [2000, 500, 120] }),
  squid: fish(0.55, { roll: 1 }), lobster: fish(0.55, { lods: [9000, 2500, 500], roll: 1 }), moray: fish(1.3), lionfish: fish(0.35, { lods: [8000, 2000, 400], roll: 1 }),
  parrot: fish(0.6), eagleray: fish(1.3, { roll: -1 }), wrasse: fish(0.28, { lods: [3000, 700, 160] }), trevally: fish(0.65), barracuda: fish(0.6),
};

const live = (o) => ({ dir: 'shark', center: true, tile: 1024, crumbs: 0, bake: false, organic: true, ...o });
Object.assign(MANIFEST, {
  // all five sharks are modelled in Blender: scripts/blender/{blacktip,hammerhead,greatwhite,mako,megalodon}.py on shark_body.py
  turtle: live({ length: 1.1, lods: [7500, 2000], skip: (p, m) => m?.getAlphaMode() === 'BLEND' }), manta: live({ width: 4.2, lods: [9000, 2400] }), rightwhale: live({ length: 14, lods: [14000, 3000], skip: (p, m) => m?.getAlphaMode() === 'BLEND' }),
});
const coral = (width, o = {}) => ({ dir: 'reef', width, lods: [9000, 2200, 500], tile: 1024, rough: 0.85, crumbs: 0.02, sink: 0.06, ...o });
const rock = (ph, width, o = {}) => ({ dir: 'reef', ph, width, lods: [9000, 2000, 420], tile: 1024, rough: 0.9, bake: false, sink: 0.12, ...o });
Object.assign(MANIFEST, {
  // everything else that grows is modelled in Blender: scripts/blender/corals.py
  pavona: coral(1.6), deepcoral: coral(3.2),
  boulder1: rock('boulder_01', 4), boulder2: rock('namaqualand_boulder_02', 5), boulder4: rock('namaqualand_boulder_04', 4.5), boulder5: rock('namaqualand_boulder_05', 4), rocks: rock('namaqualand_rocks_01', 6),
});
const prop = (o) => ({ dir: 'props', lods: [12000, 3000], tile: 1024, rough: 0.8, ...o });
Object.assign(MANIFEST, {
  helicopter: prop({ width: 9, lods: [24000, 6000, 1500], bakeSize: 2048, cover: [[346, 290, 170, 32], [416, 326, 28, 18], [606, 73, 48, 47], [602, 48, 60, 24]] /* a regiment's name, an emblem, a web address */ }),
  boat: prop({ width: 13, tile: 512, crumbs: 0, erase: [[100, 612, 88, 130, -90]], // a ZODIAC life-raft label
    lods: [20000, 6000], doubleSided: true }), arms: prop({ width: 1, crumbs: 0, lods: [6000], organic: true, rough: 0.6, blender: true }), knife: prop({ ph: 'fish_knife', height: 0.36, crumbs: 0, lods: [3000] }),
  buoy: prop({ ph: 'ocean_buoy', height: 1.4, crumbs: 0 }), shell: prop({ ph: 'lambis_shell', width: 0.22, lods: [2500, 400] }),
});

/** Poly Haven surfaces and skies. */
export const TEX = { sand: 'aerial_beach_01', reef: 'coral_ground_02', rock: 'seaside_rock', wall: 'rock_face_03' };
export const SKY = { morning: 'qwantani_sunrise_puresky', noon: 'kloofendal_48d_partly_cloudy_puresky', dusk: 'belfast_sunset_puresky', blue: 'qwantani_puresky', storm: 'overcast_soil_puresky', night: 'kloppenheim_02_puresky' };
