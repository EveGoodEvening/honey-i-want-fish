# AGENTS.md

First-person spearfishing + cooking game 「老公，我想吃鱼了」 — three.js + Vite, plain ES modules (no TypeScript, no
framework). Read `docs/DESIGN.md` first: it is the module contract. v2 (2026-12) replaced the older third-person shark
fighter completely; that code and its scenarios are only in git history.

## Commands

- `npm run dev` / `npm run build` / `npm run preview` — all bind 127.0.0.1.
- `node scripts/sim.mjs [day …] --runs N --limit s [--gear 0..3] [--skill 0..1] [--verbose]` — no browser, no gate: the real
  Game / Fish / Predators / Gun / Diver on stub graphics with a bot diver. `OK` = every run came home with the order.
  The bot knows where every fish is, so its times are a floor, not a player's time. Day 6 needs `--limit 400` (≈ 60 s wall).
  Run days in parallel processes, two or three at a time.
- `node scripts/sim.mjs --rules` — targeted regressions for gameplay bugs already fixed once; ends in `RULES OK` (≈ 15 s).
- `node scripts/audio-check.mjs [--seconds N]` — audio engine on a mocked WebAudio graph; prints `AUDIO OK`.
- Browser (always through the gate, in the background):
  `~/.claude/bin/heavy-gate -n 1 -l shot -- node scripts/shot.mjs [--dist] --params 'manual&god&quality=medium' --out .smoke [--scenario file.mjs]`
  — prints JSON with console errors; `manual` stops the loop so `step(n, dt, render)` drives it.
- Whole-flow check on the real loop with real keys (after `npm run build`):
  `… -l flow -- node scripts/shot.mjs --dist --params 'quality=low&god' --size 960x540 --out .smoke --scenario scripts/flow.mjs` — ends in `FLOW OK`.
- URL flags: `quality`, `manual`, `god`, `freemouse` (no pointer lock), `weather=<name>`.
- Assets: `npm run assets:fetch` (raw files into the git-ignored `.assets-raw/`), then `npm run assets:build`.

## Conventions

- One class per subsystem, `new X(game)` with `update(dt)`; talk through `game.events` or public fields listed in DESIGN.md.
- No per-frame allocations in hot paths; module-level temp vectors.
- Third-party assets: CC0 or CC BY (no ND / SA), every one listed in `public/CREDITS.txt`. Audio stays synthesized.
  Exception: 3 DigitalLife3D models are CC BY-NC, fine only while the game is a free web page without ads, donations or sales.
  Add no more NC assets; `node scripts/assets/sources.mjs --commercial` lists what must be replaced before any commercial use.
- UI text is Chinese. Commit messages must not contain Claude/AI attribution lines (a hook blocks such commits).
- Pushing `main` deploys GitHub Pages.

## Lessons

- Versions: Node 24.22.1+, `three@0.186.1`, `vite@8.4.5`, `playwright@1.64.1`.
- Run a bot to the *end* of a mission, not just to the kill: the dead megalodon still pushed the diver and drowned every run,
  and a spare tank at a hand-typed depth was inside the seabed. Clamp placed props to `world.height()`.
- A state timer that starts an attack must check the attacker faces the target: a charge begun facing away ended on its first
  frame as a "miss", so players got warnings for attacks that never came.
- Any change to shark steering must pass both `--rules` checks: an idle diver gets bitten *and* a timed side kick dodges. Making
  the turning "correct" once made every charge undodgeable. A charge locks its line at eta < 0.95 s.
- Never steer by normalized lerp of directions: it stalls near 180°. Rotate by a capped angle.
- `wreck.json` / `deep.json` are generated: never edit them. After `run.sh wreck` always run `node scripts/assets/wreck.mjs` too, or walls and plates part company; then `--rules` (routes through
  the hull) and `sim.mjs 3 --runs 4`. Tile UVs are stored / 64: anything mapped by world position must be shifted into 0…64 m first (`to_object` asserts it).
- Corals on thin plates (`World._garnish`): the foot of a colony shows through the ceiling below. Lift it, and grow none on a roof you can stand under.
- `boundingSphere.center` is live: `g.translate(-c…)` moves the very vector you read. Clone it, or lod 0 lands somewhere else than lod 1 (once a black wall across the trench).
- Scans of cliff faces are open shells. On flat ground or seen from behind and below they are black shreds; keep them against a slope.
- Basalt columns (`deep.py pillar`): a drum may only swell *out* of its cell. Where drums of one column had different widths and no ledge between them, the slits showed bright water and read as cracks in
  the mesh. A Voronoi cell shares its corners with its neighbours, a hexagon grid reads as a stepped skyscraper.
- `weld()` after `quantize()` in `scripts/assets/wreck.mjs`: Blender's exporter keeps identical corners apart, welding saved 10-15 %. Rounding attributes to fewer steps saves nothing with meshopt.
- A `THREE.LOD` measures to its centre. For something fifty metres tall that is wrong all the time; `Tall` in `deep.js` measures to the nearest point of its axis.
- `Fish` gives eels only the first 14 `homes.moray`; the wreck's dens are therefore `unshift`ed.
- Sim stubs must use the weather's real wave amplitude, or surface bugs only appear in the browser.
- Objaverse licence labels are wrong for some models. Trust `asset.extras.license` inside the GLB (`sources.mjs` reads it).
- An uploader's CC licence proves nothing if the mesh is ripped. The first megalodon (CanYuTsai on Sketchfab) matched the Battlefield 4
  one (3750 faces / 1999 vertices, uploaded by others since 2017) and was dropped; ours is generated from
  curves by `scripts/blender/shark_body.py`. Many free megalodons are game rips. Before adding a hand-made model, search
  Sketchfab for older uploads with the same face and vertex count.
- Look at a prop's *texture*, not only renders, for real brand labels: the fishing boat carried a ZODIAC life-raft sticker.
  `erase` in the manifest paints over it. The helicopter carried a regiment's name, an emblem and a web address: `cover` does the same on a rebuilt atlas.
- Shader snippets have licences too (Shadertoy defaults to BY-NC-SA). Write hashes and noise ourselves, or credit them in `THIRD_PARTY_NOTICES.txt`.
- `sources.mjs` drops a credit when its manifest entry goes. Before deleting a model, check that no Blender script derives from it (`food.py`: two fish; `arms.py`).
- When the megalodon's shape changes, re-measure `BOSS` in `Predators.js`: spears passed through the outline and the camera entered the
  body while it shared the slimmer sharks' spheres.
- The megalodon is deliberately our own model (it no longer derives from the CC BY great white, so that credit is gone): never import
  or trace an uploaded one. Bugs fixed after that swap, to re-check on every new version: hit and push spheres
  off the mesh, the jaw dragging the gills, a colour seam on the mirror line, the eye out of its socket, fins through the plate (day 6 dish).
- Blender assets: `scripts/blender/run.sh <name>` (gated) → `.assets-raw/blender/` → `scripts/assets/pack.mjs` → `public/assets/`.
- `arms.glb` / `speargun.glb` come from `scripts/blender/{arms,speargun}.py`, not `assets:build` (`blender: true` in the manifest skips them).
  Keep DJMaesen's credit while the hand shape derives from it.
- Finger axes: averaging skin around a guess drifts to the neighbouring finger and leaves fingertips weighted to the palm (spikes when
  curled). Offset every skin point inward by a finger radius first, then average.
- Things attached to the view must use the camera pose of *this* frame (`ViewModel.camQ`, `Gun.late`): the gun updates before the camera.
- All five sharks are generated by `scripts/blender/{blacktip,hammerhead,greatwhite,mako,megalodon}.py` (shared
  `shark_body.py`), not by `assets:build`; `scripts/assets/megalodon.mjs` is unused. Each export prints `RIG` and `SPHERES`: copy them to `RIGS` in `swim.js` and the sphere tables in `Predators.js`.
- Judge a shark head-on with the mouth open: that is the frame every charge shows. Nostrils drawn as long level slits on a pale snout
  read as sleepy smiling eyes. Keep them short, steep and low, bring the dark back down over the snout, and show the real eyes.
- A predator mesh must have its body axis and mouth on y = 0: the bite, the parry ring and the hit spheres all use the axis. The old
  hammerhead hung 0.1 L below it, so it bit from the diver's feet and spears passed through its head (`--rules` now checks every head).
- Everything in the diver's hands is drawn in its own depth slice (`HELD` in `water.js`; `heldHook`, `aSwim.w` for the held fish): a new held material needs
  `heldHook`/`onTop`, a new pass that reads depth must undo it as `viewPos` in `Post.js` does. Objects that also exist out in the world (the flying spear) need their own material without it.
- Fish meshes are not centred on x = 0 (the bluefin's tail stem is 4 cm off). Fit hands to `outlines()` of the mesh, never to half sizes round the axis.
- What appears only in a fight (knife, flying spear, line) must be made visible for the one frame in `Game._warm()`, or its program compiles in the fight.
- The torch lamp sits ahead of the gun. It must draw back as a predator closes in (`Predators.close`), or the snout swims past it and
  turns half black in the frame that matters most. Move it without lag on approach: a charge covers 0.25 m per frame.
- glTF normal maps need `normalScale.y = -scale` in our own materials (no tangents); with `+` every bump is lit upside down.
- Every `shark:charge` needs an end event (hit / flee / deflect), or the HUD's parry ring closes on nothing.
- three counts *visible* lights in the program key, even at intensity 0. Toggle intensity, never `visible`, or every lit
  material recompiles mid-dive.
- Pointer lock is refused for ≈1.3 s after Esc. `game.waiting` freezes the dive and shows a hint until the mouse is captured;
  after three refused clicks plain mouse movement steers.
- Film grain scaled by `1 - luminance` must clamp luminance: HDR values turned the sun disc into white noise.
- In three's *depth* material the `beginnormal_vertex` chunk sits inside an `#ifdef`; do not rely on variables declared there.
- `Weather.set()` returns one shared promise per weather; await it before showing a scene, or the last mission's light leaks in.
- glTF metalness maps on scanned animals turn them black under water: force metalness 0.
- Look at a scan's texture for ink too: the "rosebrain" coral was a museum specimen with its catalogue number on the base. It and `brain` (a slab of
  dead base) are replaced by the Blender kinds `dome` and `lobes`.
- Never put code after a `//` comment on the same line when joining lines: that swallowed the helicopter's `_voxel` call and she lost all collision with every check still green. `--rules` now shoots rays at her.
- Collision tests with a shark's centre prove nothing: 76 % of frames had its *body* through a plate. Test the segment nose → tail (`Predators._pierced`, `--rules`).
- Open-shell scans (`rockface*`, `cliff`) only work seen from the front: from the trench they were black shreds. Along the reef edge stand whole boulders now.
- A rigid flat mat on a boulder bridges the curve and shows its rim. Encrusting growth belongs in the rock/ground shader (`CRUST_PARS`), not in a mesh.
- Reef thickets need reef ground under them (`World._spread` → `aReef`), or colonies read as dots on sand. Rock colliders are fitted balls (`World._fit`):
  one ellipsoid let the eye into the stone, and hiding that with near-dither made rock see-through.
- Extra or missing `r()` draws in `World._place` move every later rock and home: a decoration change once made day 3 twice as long. Decoration draws from `g`,
  the wreck ring has its own seed; run `sim.mjs 3 --runs 6` after touching placement.
- `scripts/sim.mjs` uses box geometry, so rock colliders there are not the real ones; check collider changes in the browser too.
- Garnish on food follows a height map of the dish (`Heights` in `scripts/blender/food.py`). Open the map (min, then max filter) first, or strands
  climb every fin that stands on edge and end up as spikes.
- Packed GLBs are quantized: the node matrix also holds the mesh's own offset and scale. Move an instance by a delta (`v1.x += …`), never by
  overwriting its translation, or it lands beside its place.
- A lightmap split over several channels must use one fixed scale for all objects; normalising per object made neighbours disagree in brightness.
- Our packed GLBs are quantised: a node's matrix also carries the offset and scale of its vertices. Move an instance by a delta, never by
  setting its position, and scale it about an explicit pivot (the lobster halves landed beside their garlic). Normals are packed and shared: no `computeVertexNormals()` on them.
- Blender: an open sheet whose normals look inwards renders fine but bakes grey (its AO is 0). A baked material whose name is taken is exported as `name.001`,
  and a lookup by material name then finds nothing (white steak).
- Injected GLSL written on one line needs `/* */`: a `//` comment swallows the closing brace.
- A giant fish steak with closed flake rings (round the bone or round each loin) reads as timber, and so do dark lines on cream flesh.
  Fish = open belly between two flaps, flakes folded to a V, rosy flesh with WHITE lines, white fat line, one dark skin all round.
- Burn / wet effects that fade out with luminance never show on white food. Tint everything, then add scabs from noise in metres (`vLoc`).
- Rings of a mesh pressed onto a cutting plane frame the cap in the colour of the outside if the end is narrower; keep the section constant and drive the colour by 3D position.
- When another agent's half-written file breaks the page, run your screenshots from a private copy of `src public scripts` (hard-linked `node_modules`) under `.smoke/`.
- A gated browser run may queue for many minutes. Check that its log ends with `}` before looking at images, or you judge old ones.
- Browser runs: `scripts/browser.mjs` starts the installed Chrome stable as the unprivileged account `omp-chrome` (`HONEY_CHROME_USER`) with its own throw-away profile and attaches over CDP. Never fall back to `--no-sandbox` or relax `/root` permissions.
- Keep local/CI Node on the documented secure 24.x
  floor, pin workflow actions to reviewed SHAs, and never push audit branches to
  `main` just to verify them: that workflow deploys GitHub Pages.
- Chromium moves itself into its own `app-org.chromium.Chromium-<pid>.scope` via the D-Bus
  session bus, escaping heavy-gate's cgroup and memory cap (one lavapipe browser was
  OOM-killed at 7.7 GB). `scripts/browser.mjs` launches it with
  `DBUS_SESSION_BUS_ADDRESS=disabled:`. Any other launcher must do the same.
- The 7.7 GB growth itself was not a game leak: headless Chromium floods a pointer-locked
  page with ~26k synthetic `pointerrawupdate`/s (browser + renderer +60–80 MB/s each, never
  drained while a `--step` evaluate blocks the renderer). `scripts/shot.mjs` stubs
  `Element.prototype.requestPointerLock` in an init script; custom launchers must too (or
  pass `?freemouse`). Repeated retries / victory loops / 5 min of play stay flat in memory.
- A hook-blocked Bash command runs none of its parts. Don't bundle file edits with a
  `git commit` in one command; if a commit is blocked, re-check that the edits exist.
- Smoke JSON logs are prefixed by heavy-gate queue messages; parse from the first `{` line.
  Quote `--params` with single quotes (`'manual&god'`).
- Only WenQuanYi Zen Hei is installed for Chinese in headless; screenshots show sans text
  where real machines get the serif stack.
- Never bind Ctrl to a gameplay action: Ctrl+W closes the browser tab.
- three@0.186: `PCFSoftShadowMap` was removed (falls back to `PCFShadowMap` with a console
  warning); use `PCFShadowMap` and soften with `light.shadow.radius`.
- With a dark impulse response, a WebAudio `ConvolverNode` with `normalize=true` boosts lows
  by ~14 dB; normalise the IR by hand to a fixed energy and high-pass the reverb input.
- PostFX: chromatic aberration must run in display space (after tone mapping); in HDR it
  splits bright sparkles into pure R/G/B pixels.
- CSS: a `.root h2 {margin:0}` reset beats single-class component rules; use `:where()` for resets.
- GPU timing: `gl.finish()` is NOT a sync point in Chromium (it returns at once; the
  backlog then surfaces as multi-second stalls in later `getProgramParameter` calls). Time
  GPU work with a 1×1 `readPixels` barrier from a private RGBA8 renderbuffer FBO
  , restoring the bindings for three.
- GLSL `pow(x, y)` with negative `x` is NaN (black/white specks), and MSAA can evaluate
  varyings outside the triangle, i.e. past [0, 1] — clamp before `pow`.
- A `requestAnimationFrame` callback runs *before* that frame's paint; to let the browser
  paint between chunks of work, queue a task from inside the rAF.
- three@0.186 program cache: values that differ per instance/species but are injected via
  `onBeforeCompile` must be uniforms — `customProgramCacheKey` is shared, so baked-in
  constants leak from one material to another.
- Distance fog must not fully veil Snell's window (a wide bright source: in-scatter replaces
  most out-scatter).
- Chrome's DynamicsCompressorNode adds automatic make-up gain (~+6 dB on a −16 dB/3:1 glue);
  trim into the master chain instead of chasing individual sound levels.
- Wait for a gated background run with `timeout N tail -f log | grep -m1 '^{'` (foreground
  `sleep` is blocked). The gate hook also blocks commands that merely *name* the browser
  script (e.g. `node --check scripts/smoke.mjs`) or contain browser-launch text in a heredoc;
  edit such files with the Edit/Write tools.
- Many rendered `__game.frame()` calls inside one `page.evaluate` queue seconds of GPU work
  on lavapipe; until it drains the page's rAF stalls, so a following `page.click` times out
  on "waiting for element to be visible, enabled and stable". Stub `post.render` for
  simulation-only stepping, or drain with a 1×1 `readPixels` before clicking.
- First-use stalls only show on the *real* rAF loop. `--step` and `--perf` sync the GPU
  every frame, so there is never a backlog. A program's first draw (three's
  `getUniforms` → link check + reflection) waits for every queued frame, which cost 0.7–0.8 s
  at the shark reveal on lavapipe while every stepped harness read 7–27 ms.
  Measure on a production page without `manual`.
- three@0.186 `material.alphaToCoverage`: drops the `OPAQUE` define (the fragment alpha is
  written and becomes MSAA coverage), does nothing on a single-sampled target (low preset,
  `noPost` canvas: dither + `discard` there), and makes WebGLShadowMap set `alphaTest = 0.5`
  on that mesh's shadow-depth material — a `customDepthMaterial` too — i.e. another
  depth-program variant. Keep camera-distance fades out of shadow-depth shaders (they'd be
  measured from the light's camera and cut holes in the shadow).
- The left hand does one job at a time: `Gun.busyHand` (catch held up, knife out) pauses the reload clock and queues a reload press. Any new
  left-hand action must join it, or the gun loads itself while the hand is elsewhere. The knife is drawn and put away below the frame.
- `player.camera()` runs *after* `gun.update()` and resets the torch: anything that moves the torch or needs the drawn camera goes in `Gun.late()`.
- Every material in the diver's hands needs `heldHook`/`heldMaterial`; without it the item is black at night (the torch starts in front of it).
- World culling must use the widest field of view (`settings.fov + 7`), never the zoomed one, and pad by the slack at which `World.update` skips a rebuild:
  aiming narrows the view, and releasing it left bare rock at both sides (`--rules` checks it).
- A leaf-thin coral plate with near-zero translucency reads as a black hole when its underside faces the camera; give thin layers `thin` in `floraMaterial`.
- A shadow stand-in from a coarser LOD must lie inside the fine one, or it stripes it (`self: true` in `FLORA` casts its own LOD).
- Adding a trailing `#` comment to a one-line `a; b; c` Python statement silently drops `b; c`: it once erased the alpha of all near seagrass.
- Staged moments: view them with `SHOTS=entry,entryfoam,climb,catch,catchmeg,reveal,megdead,drown` in `look.mjs` (`cine: [which, seconds]`). Scripts call `beginDive()`
  without `intro` and get control at once.
- A scripted predator state (`show`) must be able to start: the boss went from `patrol` to `stalk` first and its entrance never fired. Its trigger waits for `dir.seen`.
- What a sequence borrows (ambient animals, gun, wave height, lamp, trophy) is given back in `Director.stop()` / `GearShow.hide()`, never at the end of the path: a skip never gets there.
- The CC boat model has two starboard wires at neck height across the way to the ladder; `unrig()` in `BoatScene.js` drops those triangles at load.
- Euler order: `quaternion.setFromEuler(E)` with a shared `E` keeps whatever order its last user set, and near y = 90° writing `rotation.z` afterwards can turn the
  object on its side (the towed megalodon did, on some paths only). Use `rotation.set(x, y, z, 'XYZ')` and animate one known axis.
- The sea surface is opaque from above, so with the eye in air nothing visible is submerged: `Game._render` sets `WATER.uSea` to -50 then. Any guessed trough height leaves a green band on hull and catch at some point of the swell.
- That holds only while the near plane (0.06 m) is clear of the water. Within about 5 cm of the surface it cuts the sea open: `Game._lid` detects it, the frame is drawn as from air, and `Post` (`uLid`) adds water, veil and meniscus to the wet pixels. `Diver.camera` keeps a resting eye 0.1 m (`LID`) away from the surface.
- In a storm the eye can be under water *and* above y = 0. Any path length written as `-camera.y / dir.y` then goes negative (black bar on the horizon from the god rays).
- Reflections of the boat are closed form (`mirror` in `Surface.js`): marching a distance map gave steps and combs. Dimming an HDR sunset by blending turns it acid yellow; compress and desaturate it first.
- GLSL `smoothstep(a, b, x)` with a > b is only safe while a > b holds for *every* input: the drops on the mask swapped edges as they dried and shuffled the screen into tiles. Step screen effects through their whole fade at 1/30 s, not only at the start and end.
- State that a sequence sets (`busy`, `dir.show`) must be cleared in `Director.stop()`, not only in its happy end: pause → title leaves half way. `flow.mjs` covers both.
- `flow.mjs` waits in game time (`diveT`), not wall time: on a busy machine the loop runs in slow motion and fixed waits fail.
