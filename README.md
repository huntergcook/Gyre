# Gyre

Battling spinning tops in the browser, built on a serious physics simulator.

**Play:** https://huntergcook.github.io/Gyre/

Pick a metal, hit Randomize, and battle. Or build a top from scratch: 50 materials, 16 blade outlines, moulded plastic trim, core and tip. Battles are computed ahead of the picture, so you can scrub, replay and slow them to 1/100 speed.

## Run it locally

No build step. Serve the folder and open it:

```
python3 -m http.server 8000
```

Three.js loads from jsDelivr, so the first visit needs an internet connection. Path-traced photos need a real GPU.

## What is simulated

- **Motion:** six degrees of freedom per top at 24 kHz, 144 kHz in contact. Free spinning is solved exactly.
- **Loose parts:** blade, core, tip and plastic have real clearance, so they clatter against each other after a hit.
- **Contact:** sharp stepped edges, elastic flattening, blades that bend and ring, permanent dents, work hardening, burrs, flash heating and metal transfer. Metals rarely crack or chip, as in real life.
- **Materials:** 50, from magnesium to osmium, plus magnets, gallium, memory metal, metallic glass, stone, ice, chocolate, cork and rubber. Magnets pull and brake, gallium embrittles aluminium, sparks depend on the pair.
- **Breaking:** brittle blades crack from the point of impact into solid pieces that tumble, hit the other top and can break again.
- **Whole-top contact:** blade, trim, core, gear and tip can all strike each other.
- **Unbalance:** parts sit slightly off centre and crooked, tips run out of true, floors ripple.
- **Damage:** tops stay worn between battles, with an inspector that goes to each mark.
- **Real stadiums:** three arenas built to published measurements (square with toothed rail and three exits, classic three-wall, compact).
- **Arena:** bowls in five outlines, a rail that meshes tooth by tooth, flexible walls, a loose domed lid that can be knocked off, and a stadium that slides on the table.
- **Lock:** a three-click ratchet between blade and core.
- **Wear:** tops keep their dents, scratches, cracks and lost balance from battle to battle.
- **Launch:** a hand pulling a rack or cord, with human scatter.
- **Sound:** no samples. Pitches come from a vibration solve of each blade's outline.

## Crazy mode

The Crazy button (or the C key) takes the same battle on a trip through eleven places: burning up through an atmosphere, a storm sea, a black hole, a sold-out show, a volcano, a neon city, the deep ocean, the inside of a giant clock, the northern lights, a fractal and a digital void. Next (or N) skips ahead. Each place reacts to the hits and has its own synthesized soundtrack, part of it played by how much spin the tops have left. It only reads the recording and never touches the physics. It has flashing lights, which are toned down when the system asks for reduced motion.

## Check it

```
npm run check                                   # 16 cases against theory
node tools/lid.mjs                              # throws 360 tops at the lid
node tools/finishes.mjs '{}' 80                 # how battles between random tops end
node tools/battle.mjs 4 overdrive               # round robin of the classic designs
```

## What to trust

The mechanics match theory, and solo spin times, round lengths and blade tones land in the range hobbyists have measured on real tops. Known gaps: the fastest attackers still outrun filmed ones, and lock strength, lid clips, casting flaws, floor films, joint play, assembly errors, gallium speed, magnetic braking and air swirl are estimates. The Lab tab has the full list, the assumptions you can change, and tools for matching the model to a top you own.

## Files

| File | Job |
| --- | --- |
| `physics.js` | engine and arenas |
| `parts.js`, `trim.js`, `random.js` | metals, parts, plastic, randomizer |
| `baker.js`, `player.js`, `worker.js` | compute a battle ahead, then play it back |
| `modes.js`, `audio.js`, `acoustics.js` | blade vibration, sound, recording analysis |
| `render.js`, `scars.js`, `trace.js` | drawing, marks cut into the metal, path-traced photos |
| `lab.js`, `study.js` | experiments, theory checks, stored results |
| `crazy.js`, `ride.js`, `worlds.js`, `crazysound.js` | crazy mode: particles, auras and hit effects, the journey, the places, the soundtrack |
| `clash.js` | crazy mode's clashes: steel, plasma blades and lightning, synthesized in a worker |
| `main.js`, `app.css`, `index.html` | interface |

An independent project. Not affiliated with any toy maker.
