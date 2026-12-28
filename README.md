# Gyre

A physics engine and sandbox for battling spinning tops. Pick shapes, metals and arenas, and see what really happens when they meet.

**Play:** https://huntergcook.github.io/Gyre/

[![Watch the video](video/thumbnail.jpg)](https://huntergcook.github.io/Gyre/video/)

The engine is plain JavaScript with no dependencies. It runs in a browser, a worker or Node. The game is one thing built on it: 51 materials, 16 blade outlines, moulded plastic trim, cores, tips, arenas, a lab for experiments, and battles you can scrub, replay and slow to 1/100 speed.

## Use the engine

```js
import { PRESETS, ARENA_PRESETS, Baker, clone } from './engine/index.js';

const a = clone(PRESETS[0]), b = clone(PRESETS[4]);
b.blade.metal = 'titanium';

const run = new Baker({ specs: [a, b], arena: ARENA_PRESETS.basin, seed: 7 });
let c; do c = run.chunk(0.1); while (!c.over && c.t1 < 200);
console.log(c.over);      // who won, how and when
```

The same seed, tops and settings give the same battle on any device.

```
node examples/battle.mjs             # two tops, one bowl, the result
node examples/hit.mjs steel zinc     # one controlled strike between two materials
npm run check                        # 16 cases against theory
```

`Baker` runs whole battles and records them. `Sim` is the stepper underneath, for full control. `solveModes` finds the notes a blade rings at.

## What is simulated

- **Motion:** six degrees of freedom per top at 24 kHz, 144 kHz in contact. Free spinning is solved exactly.
- **Loose parts:** blade, core, tip and plastic have real clearance, so they clatter against each other after a hit.
- **Contact:** sharp stepped edges, elastic flattening, blades that bend and ring, permanent dents, work hardening, burrs, flash heating and metal transfer.
- **Whole-top contact:** blade, trim, core, gear and tip can all strike each other.
- **Materials:** 51, from magnesium to osmium, plus magnets, gallium, memory metal, metallic glass, stone, ice, chocolate, cork and rubber. Magnets pull and brake, gallium embrittles aluminium, sparks depend on the pair.
- **Breaking:** metals rarely crack or chip, as in real life. Brittle blades crack from the point of impact into solid pieces that tumble and can break again.
- **Unbalance:** parts sit slightly off centre and crooked, tips run out of true, floors ripple.
- **Wear:** tops keep their dents, scratches, cracks and lost balance from battle to battle, with an inspector that goes to each mark.
- **Lock:** a three-click ratchet between blade and core.
- **Arenas:** bowls in five outlines and three stadiums built to published measurements. Rails mesh tooth by tooth, walls flex, the lid can be knocked off, and the stadium slides on the table.
- **Launch:** a hand pulling a rack or cord, with human scatter.
- **Sound:** no samples. Pitches come from a vibration solve of each blade's outline.

## What to trust

The mechanics match theory, and solo spin times, round lengths and blade tones land in the range hobbyists have measured on real tops. Known gaps: the fastest attackers still outrun filmed ones, and lock strength, lid clips, casting flaws, floor films, joint play, assembly errors, gallium speed, magnetic braking and air swirl are estimates. The Lab tab has the full list, the assumptions you can change, and tools for matching the model to a top you own.

## Showcases

Examples of what the engine's tops can be used for. They live in `showcases/` and in the game's Showcases tab. The battle engine doesn't depend on them.

### Drive

![A top cutting through a downtown block](showcases/drive/city.jpg)

Steer a top from your garage through a downtown, a castle or a supermarket with WASD. It keeps its outline, metal and mass spread, scaled up to the map.

- Every building bay, cut stone and shelf carries weight. Cut one row of columns and a tower stands. Cut two and that side can shear off while the rest stays up. Cut enough and it all comes down.
- Overloaded walls crack and lose their windows before they go. Falling sections crush the weaker side first, snap where they bend most, and break into the slabs, wall panels and columns they were made of.
- Rubble piles up and gets in your way.
- Speed comes out of the spin, and so does every hit. Turn off the hub motor and the launch is all the energy you get.
- This part is a game-speed model, much coarser than the battles. Densities and safety factors are typical values, not taken from real buildings.

[Komagon vs. Gorigoma](https://huntergcook.github.io/Gyre/video/), a giant monster movie, was made with it.

### Crazy mode

The same battle with the same physics, staged in much stranger places. It has flashing lights.

## Run it locally

No build step. Serve the folder and open it:

```
python3 -m http.server 8000
```

Three.js loads from jsDelivr, so the first visit needs an internet connection. Path-traced photos need a real GPU.

## Layout

| Folder | What it holds |
| --- | --- |
| `engine/` | The simulator: `physics.js` (tops, contact, arenas), `parts.js`, `trim.js` and `random.js` (metals, parts, randomizer), `modes.js` (blade vibration), `baker.js`, `player.js` and `worker.js` (compute ahead, play back), `lab.js` and `study.js` (experiments, theory checks) |
| `sound/` | Battle sound, and analysis of recordings |
| `view/` | Drawing, marks cut into the metal, path-traced photos |
| `main.js`, `app.css`, `index.html` | The game's interface |
| `showcases/drive/` | `world.js` (structures, collapse, rubble), `maps.js`, and its own view and sound |
| `showcases/crazy/` | Places, effects and soundtrack |
| `examples/` | Small programs that use the engine |
| `tools/` | Longer studies, such as `lid.mjs` (360 tops thrown at the lid), `finishes.mjs` (how random battles end) and `collapse.mjs` (bringing towers down) |

## Sources

Papers, data, models and software are listed in [SOURCES.md](SOURCES.md).

## License

[PolyForm Noncommercial 1.0.0](LICENSE.md). Use, change and share the code for anything that isn't commercial, and keep the notice at the top of the license with it. The song and voices in the videos aren't covered.

An independent project. Not affiliated with any toy maker.
