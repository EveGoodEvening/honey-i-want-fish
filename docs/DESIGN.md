# 老公，我想吃鱼了 — design & module contract (v2 rewrite)

First-person, realistic spearfishing + cooking adventure. three.js 0.186 / WebGL2 / Vite, plain ES modules.
老婆 messages a craving; 老公 jumps off his fishing boat with a speargun and comes back with dinner —
each order bigger and more unreasonable than the last, until the fish wants to eat *him*.

## Pillars
1. **You are there.** First person, scanned fish/coral/rock, physically motivated water (per-channel absorption,
   in-scatter, caustics, god rays, Snell's window), breathing and muffled sound. HUD is a dive computer, not a dashboard.
2. **The hunt is the game.** Fish are wary: approach slowly, stay low, pick the angle. Shot placement decides quality.
   A hit big fish *fights*: reel when it tires, give line when it runs. Blood brings sharks; sharks steal your catch.
3. **Air is the clock.** Every metre deeper costs more air. Greed vs. going home is the core decision.
4. **It is a love story and a joke.** Dry, warm, funny messages from 老婆. Cooking closes every day.

## Loop
title (sunset, boat on the sea) → 老婆's order (phone) → jump in → hunt, bag, return to boat (any number of trips)
→ cook (3 short timing beats) → rating, money, her reply → upgrades → next day. Six days, then 自由潜水.
Out of air / out of health = blackout: wake on the boat, lose what was in the bag, keep what was already on board.

| day | order | light | place | threat |
|---|---|---|---|---|
|1|清蒸真鲷: 3 真鲷|clear morning|reef 8–16 m|none (tutorial)|
|2|红烧石斑: 1 七带石斑, 3 条石鲷|noon|reef edge, holes|blacktip sharks|
|3|蒜蓉龙虾: 5 龙虾|low sun, murkier|wreck + kelp 30 m|moray holes, hammerheads|
|4|爆炒鱿鱼: 6 鱿鱼|night|wreck slope, torch|great white|
|5|金枪鱼刺身: 1 蓝鳍金枪鱼|bright blue water|drop-off, open blue|makos (steal the catch)|
|6|「那条最大的」|storm|trench 60–90 m|megalodon (boss)|

## Controls
WASD swim along the view · Space up · C down · Shift kick hard · mouse look · RMB aim · LMB fire / hold to reel ·
R reload · E interact (grab lobster, climb aboard, refill) · Q knife (slash; timed against a charge = deflect) · F torch · Tab order · Esc pause.
Never bind Ctrl (Ctrl+W closes the tab).

## World (metres, Y up, surface y = 0)
The boat anchors at a different spot each day (`ANCHOR` in `terrain.js`); day 1 is the origin, over the reef plateau (−9…−16). North (−z): slope to the wreck basin (−32) with kelp.
East (+x): reef edge at x≈85, wall down to the trench (−95). South: open blue over −60. Soft boundary r = 230.
`world.height(x,z)` seabed; `world.collide(pos, r)` pushes a sphere out of seabed/rocks/wreck, `world.ray(a, b)` first solid hit 0..1 or −1.

## Shared game object (`src/core/Game.js`)
`game.state`: `'boot'|'title'|'order'|'cine'|'dive'|'cook'|'result'|'shop'|'pause'|'blackout'|'ending'` (set via `setState`, emits `state {from,to}`)
`game.time` `{ now, dt, real }` · `game.events` `.on(name, fn)` / `.emit(name, data)` · `game.settings`
`{ quality:'low'|'medium'|'high', sens, invertY, fov, volume, music, shake }` · `game.save`
`{ day, money, up:{tank,gun,fins,bag,suit,torch}, best:{[day]:stars}, done }` · `game.mission` (from `src/game/data.js`)
· `game.player` `{ pos, vel, yaw, pitch, depth, under, o2, o2Max, hp, hpMax, aiming, kick (0..1 effort), torch }`
· `game.gun` `{ state:'ready'|'flying'|'hooked'|'empty'|'reloading', tension 0..1, reload 0..1, dist, target }`
· `game.bag` / `game.hold` arrays of `{ sp, kg, q }` (q quality 1..3; bag = on you, hold = safe on the boat)
· `game.blood` 0..1 scent · `game.tow` `{ f, item }|null` a fish too heavy for the bag, dragged on a line (counts for the order; sharks can take it) · `game.tanks` spare air bottles (days 3–6)
· `game.waiting` dive frozen until the mouse is captured · `game.danger` 0..1 nearest threat · `game.predators` list `{ kind, pos, state, dist, hp, hpMax, boss }`

### Events
`order` · `dive` · `surface {out:bool}` · `shoot` · `spear:hit {sp, part:'brain'|'body'|'tail', pos}` · `spear:miss {pos}` · `reload` ·
`fight:start {sp}` · `fight:run` · `fight:end {ok}` · `line:snap` · `catch {sp, kg, q, item}` · `deposit {count}` · `bag:full` · `stolen {sp}` ·
`grab {sp}` · `slash` · `dodge` · `deflect {kind}` · `hurt {amount, kind}` · `shark:spot {kind}` · `shark:charge {kind, eta}` · `shark:hit {kind}` ·
`shark:flee {kind, miss}` (also ends a broken charge) · `boss:phase {n}` · `boss:roar` · `boss:dead` · `o2:low` · `o2:critical` · `o2:refill` · `blackout {why}` ·
`cook:beat {i, score}` · `cook:act {kind, score, n}` (seen in the galley: `drop` `puff` `lid` `baste` `oil` `toss` `cut` `flip` `thud` `plate`) · `result {stars}` · `buy {id}` · `msg {from:'wife'|'me'|'sys', text}` · `ui:move` · `ui:ok` · `toast {text}` · `boom {pos, weak}` (explosive tip, day 6) · `thunder` (lightning flash)

### Audio (`src/audio/Audio.js`) — `new Audio(game)`: `unlock()` (from a user gesture), `update(dt)`
All synthesized. Listens to events and polls game state. Volumes from `game.settings.volume/music`, live.

### UI (`src/ui/UI.js` + `ui.css`) — `new UI(game, rootEl)`: `update(dt)`
DOM only; builds a screen per state, HUD during `dive`. Calls `game.actions`:
`start(cont:bool)`, `accept()` (order → dive), `resume()`, `toTitle()`, `cookBeat(score 0..1)`, `cookDone()`, `toShop()`, `openShop()` (from the title), `buy(id)`, `nextDay()`, `retry()`, `freeDive()`, `setSetting(k, v)`.
`game.project(vec3) → {x, y, visible}` in CSS px for world-anchored prompts. `game.prompt` = `{ key, text }|null` (what E does now).

## Rendering (`src/gfx/`)
Forward HDR (half-float, MSAA) → SSAO → god rays (half res) → bloom → grade. `src/gfx/water.js` owns the medium: it patches three's
fog + light chunks once so **every** built-in material gets depth absorption, caustics, underwater ambient and in-scatter.
Shared uniforms live in `WATER` and are injected by reference; custom materials call `injectWater(shader)`.

## First-person model (`src/player/`)
`Gun.js` holds the rules, `viewmodel.js` the animation (it only reads game state), `gunModel.js` the gun and its code-drawn rubbers,
`hands.js` the rig. Gun space: shaft on the z axis, muzzle −z, grip below the origin. The left hand has one named target (`fore`, `shaft`,
`band`, `crank`, `slash`, `fish`); changing it blends from the current place. Finger poses are solved against signed distance functions,
so moving a hand or a prop re-fits them. `Gun.late()` runs after the camera, so the line leaves the muzzle as drawn.
Held things use their own depth slice (`HELD`, `water.js`), so rock never cuts through them; near a wall the gun swings across the body (`WALL`, `_room()`).

## Reef
Growth forms are made in Blender: `scripts/blender/run.sh reef_tiles`, `scripts/blender/run.sh corals final`, then `node scripts/assets/reef.mjs` →
`public/assets/reef/flora.glb` + a 16-layer texture strip (`LAYERS` in `reeflib.py`). `src/world/flora.js` holds the shared materials, LOD distances and
tints; `World._place` the ecology: boulders dressed by light and depth, thickets, a reef edge that thins into rubble, wall fans. `World._meadows` grows sea grass as clones
(one hue per bed), `drift` gathers rubble, `aReef` = (reef, litter) paints the ground under both; the day 1 bommie is placed last, by hand. One GLB, two flora programs.

## Wreck and trench (`src/world/wreck.js`, `src/world/deep.js`)
好运来 8, an original 26 m trawler in two halves, built in ship space (x forward, y up from the keel, z starboard) by `scripts/blender/wreck.py` on the kit `wrecklib.py`; the trench of day 6
(whale fall, black smokers, basalt stacks) by `deep.py`. Both stand on the real sea bed: `wrecklib.bed` runs `terrain.js`, so a change of the terrain there needs a new export.
`run.sh wreck_tiles`, `run.sh wreck`, `run.sh deep` (`… preview` = lod 0 and Cycles stills only), then `node scripts/assets/wreck.mjs` → `props/wreck.glb`, `props/deep.glb`, one seven-tile texture strip.
The scripts also write `src/world/wreck.json` / `deep.json`: wall triangles (cm), lobster and moray dens, light openings, `rooms` = oriented boxes of the insides, `wells` = the hatch and its rail (nothing grows in either; `--rules` checks), vent mouths.
`Walls` files the triangles in a 1 m grid (`world.walls`, `world.crags`); the sim uses the same data, so collision is testable without a browser. One material (`hulkMaterial`) draws steel, wood, bone
and vent rock: tile and tint in `aCol`, (AO, sky visibility, wear, growth) in `aDat`. `lightShafts` stands sunlight in the openings; Post's god rays know no walls.
`roof` (in `wreck.json`) is the share of sky the sand sees under her; the ground shader dims its ambient light with it. What grows on her has a flat holdfast instead of a root (`o` ≥ 1 → `aFade.z`, `flora.js`; what is above 1 is the share of sky the hull hides from it).
`World.keep` = capsules sharks steer round (both halves, the wheelhouse, the basalt); `solid` / `touch` / `nearWalls` ask plates and crags only. `Predators._hull` keeps every shark's body on one side of a plate; a charge ends when steel comes
between jaws and diver, and rooms are closed to them from the gills back, so the wreck is a refuge with dangerous windows. The basalt `stack` of `deep.py` stands up to fight depth (−21 m); `pillars` and `perch` in `deep.json` tell the boss where it is and the corals where to sit.

## Galley (`src/game/CookScene.js`, `src/ui/cook.js`, `src/game/kitchen.js`)
One room, three sets: worktop (pour), stove or cutting board (heat), laid table (serve). The table is also the background of result, shop and ending.
`ui/cook.js` owns timing and score and writes `cook.play` `{ i, on, t, level, target, held, v, c, half, n, r, done, score[3] }`; the scene only acts it out and
gives the overlay its anchors through `mark(i, v, out)`. Calls: `plate(day)` dresses the sets, `cue(i)` starts a beat, `hit(i, n, score)` a press.
To frame the scene from outside set `cook.shot = { eye, look, fov, focus }` (metres; `focus` scales the focus distance), `null` gives the camera back.
Space: x right, y up, z to the diner; worktop y = 0, table centre (0, −0.10, 1.25). A new dish = a `DISH` row + kit nodes `d<n>` (dish) and `g<n>` (last touch).
Models: `scripts/blender/run.sh galley room|props`, `node scripts/assets/unpack.mjs fish/redseabream fish/sevenband`, `scripts/blender/run.sh food`, then
`node scripts/assets/pack.mjs .assets-raw/blender/galley_<room|props|food>.glb public/assets/galley/galley_<…>.glb --tex 2048 --q 80` (food: `--q 78`; the three together stay under 5 MB).
The day 6 cutlet is painted by `scripts/blender/steaktex.py` (plain numpy, runs in seconds with Blender's own python, no gate: see its head), then baked by `food.py`. Its map holds the cut face on top (glTF v < 0.668) and the rim below; the shader relies on that split.
Clear liquids (`DISH[n].clear` = absorption per metre) are drawn twice: `clearLiquid` multiplies the picture, `gleam` adds the reflection. Overcooking is one uniform, `uChar` (browning, then scabs); `uScab` keeps steamed fish from burning.
The room's lightmap travels in the glTF emissive slot (red = lamps, green = daylight), so the weather of the day only changes two uniforms.
Depth of field: `post.params.focus` (metres, 0 = off) and `aperture`; skipped on low quality.

## Staging (`src/game/Director.js`, `src/world/BoatScene.js`, `src/game/GearShow.js`)
Two kinds of beat. *Sequences* own the camera in state `cine` (nothing else is simulated): `dir.entry(done)`, `dir.aboard(done)`. *Moments* run inside `dive`:
the megalodon's entrance (`_watch` / `_reveal`, predator state `show`; the camera is nudged, the mouse always wins), its last shot (`dir.hold`: the sea runs on, the
diver waits) and the blackout (`_drown`, driven by `player.dying`). A fresh Space or click ends any of them, Esc too in a sequence. All advance with the simulated frame, so `stepN` works.
`beginDive(free, intro)` plays the jump only when `intro` is true; the menus ask for it (order accepted, free dive), retry and scripts do not. `dir.stop()` drops everything and gives back what it borrowed.
Eye paths are keys in boat space (`ENTRY`, `BOARD`, `LOOK`); `DECK`, `LADDER` come from `BoatScene`. The Director writes Post's `mask`, `sheet`, `foam`, `foamL`; `dir.hush` 0..1 quietens the audio.
`BoatScene` also holds the catch on deck (`lay` / `unlay`), the fin tied alongside (`trophy`), the way home (`voyage`) and the cameras of title, order and ending.
The dead megalodon is towed tail first (`TOW`), head past the stern. `BoatScene.outline` writes the distance to hull and carcass at the water line into `Surface.u.uHull`; the sea uses it for contact shade and foam, so whatever else floats there needs an outline too. The mirror image is two ellipses in `Surface.js` (`mirror`), sized by hand for hull and carcass. `trophy(true, true)` rolls the carcass the other way, face to the deck, for the climb.
`GearShow` puts the shop's item on the galley table through `cook.scene`; `pick(id)` follows the focused row and `GEAR_NAMES` names the levels.
Props: `scripts/blender/run.sh gear` → `node scripts/assets/pack.mjs .assets-raw/blender/gear.glb public/assets/props/gear.glb --tex 2048`. Logo: `node scripts/logo.mjs` → `src/ui/logo.js`.

## Assets
Sources and licences: `scripts/assets/manifest.mjs` → `public/assets/`, credits in `public/CREDITS.txt` (CC0 / CC BY, plus 3 CC BY-NC models by DigitalLife3D: free, ad-free web use only).
Raw downloads live in the git-ignored `.assets-raw/`. Audio is synthesized.
