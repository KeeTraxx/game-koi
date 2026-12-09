# Design

## Context

Everything happens in `docs/src/scripts/threejs-example.ts`, which loads
`gb_model.glb`, swaps the `Display` material for the live screen, hangs the model off
a `pivot` that rocks it, and creates `GameKoi` lazily on the first ROM. Until then,
`koi` is `null`. `OrbitControls` owns the scene canvas's pointer events.

Facts about the model, checked in the `.blend` (nothing changes there):

```
  node           origin = bbox centre   rotation   above body surface
  DPad           yes                    0,0,0      ~1.0 mm
  A-/B-Button    yes                    0,0,0      ~1.3 mm
  Start/Select   yes                    0,0,0      ~1.3 mm
```

No button is rotated, so "into the body" is the same axis for all of them: Blender
−Z, which is **−Y** in the glTF frame each node's `position` lives in. Scales are
unapplied (A-Button's Z scale is 0.003), which does not matter for `position`. The
D-pad's scale is 1. `MainBody` has no holes; the buttons overlap it and the opaque
body hides that, so sinking a button into it looks correct.

On the device, "up" is Blender +Y, which is **−Z** in glTF. So in the D-pad's local
frame: up = −z, down = +z, right = +x, left = −x.

## Goals / Non-Goals

**Goals:**
- One source of truth for what looks pressed (the emulator's held set), so the
  model can never show a different state from the emulator.
- Keep the code that maps hits to buttons pure and separate, so a reader can follow
  the example without wading through three.js plumbing.

**Non-Goals:**
- Reusable code or package API. This stays in the docs example.
- Changing the Blender model, `export.py` or the `.glb`.
- Larger invisible hit areas for touch. Revisit only if testing on a phone shows the
  ~1 cm buttons are too hard to hit.
- Power LED or other visuals driven by emulator state.

## Decisions

### Pointers set a desired button set, and the diff is what gets pressed

Each active pointer id maps to the buttons it holds (the D-pad can hold two). After
any pointer change, the page takes the union over all pointers, compares it with the
previous union, and calls `koi.press` for buttons that were added and `koi.release`
for ones that were removed.

*Why*: two fingers on A, or a finger on the D-pad's up arm plus a diagonal on the
same pad, must not release a button that another pointer still holds. Keeping a
count per button would do the same, but the union-and-diff is simpler and has no
count that can drift.

Each pointer's buttons are decided **once, on `pointerdown`** and kept until
`pointerup`/`pointercancel` (the spec's "direction is fixed" requirement). The page
calls `setPointerCapture`, so the up event arrives even after the pointer leaves the
canvas.

### What looks pressed comes from `GameKoi`'s events, not the pointer

`koi.on('press' | 'release')` gives a `pressed` snapshot after every edge. The page
stores that as the visual state and renders from it, so keyboard and gamepad presses
animate the model as well. The pointer code only ever calls `press`/`release`.

Before a ROM exists there is no `koi` and so no events. In that case the pointer's
desired set is used as the visual state directly. When a ROM is loaded (the first
`GameKoi.create`, or `loadRom`), all pointer holds are dropped. `loadRom` already
releases everything and emits the matching `release` events, so the model returns to
rest. A pointer that is still physically down then sends a `pointerup` that changes
nothing.

*Alternative*: animate straight from the pointer, and separately from the
events. Rejected, because two paths writing the same visual state can disagree.

### Hit-testing: raycast the whole model, the first hit decides

A `Raycaster` from the pointer tests every mesh in the model, not just the buttons.
If the nearest hit is the body, nothing is pressed. That way a ray that would reach a
button only through the body, from behind or at a grazing angle, does not press it.
The hit mesh's name is looked up in a table:

```
  A-Button -> a        Start-Button  -> start
  B-Button -> b        Select-Button -> select
  DPad     -> (direction from hit point)
```

That follows the pattern already on the page (`getObjectByName('Display')`). Custom
properties exported as glTF `extras` were considered, and they would be the right
choice for a model reused elsewhere. For a single example they add a Blender edit
and an `export.py` flag in exchange for no visible difference. The page checks for
all five names on load and reports a missing one, the same way it reports a missing
`Display`, so a rename in Blender fails loudly.

### D-pad: eight sectors plus a dead zone, in the pad's local frame

The hit point goes through `dpad.worldToLocal` to get `(x, z)`. That undoes the
model's rescale, the page's quarter turn and the rocking, so the numbers are in
metres on the real pad (about 19.7 mm across). Then:

```
            -z (up)
        UL   |   UR          r < dead zone (~20% of half-width) -> nothing
     ----\---+---/----       otherwise: angle of (x, -z) in 8 sectors of 45 deg,
   left   \  |  /   right    centred on the arms; corner sectors give two
     ------- * -------       directions (e.g. down+right)
          /  |  \
        DL   |   DR
            +z (down)
```

This is a pure function of `(x, z, halfWidth)` in the new `threejs-buttons.ts`.
Splitting the pad into four meshes in Blender was rejected: a real D-pad is one rocker
on a central pivot, and the diagonals fall out of the angle for free.

### Animation: ease each node toward a target, in the parent's frame

Each button node's rest `position` (and the D-pad's rest `quaternion`) is recorded on
load. Targets:

- A, B, Start, Select: `rest.y − depth`, depth ≈ 1.1 mm. They stick out ~1.3 mm, so
  they stay just proud of the body when pressed.
- D-pad: tilted ~8° toward the held direction (a vector summed from the held
  directions, so diagonals tilt to the corner), about an axis in the pad's plane
  perpendicular to that vector, with the pressed side going in. Plus a ~0.3 mm sink,
  because the pivot is at mid-height: a pure tilt would lift the far edge out of the
  body, and a real rocker's pivot is below the pad.

Each frame, every node moves toward its target by `1 − exp(−dt/τ)` with τ ≈ 25 ms.
That gives a short press that looks the same at 60 Hz and 120 Hz. Offsets are in
the parent's (glTF) frame, so they come out right whatever the model's scale.

*Alternative*: animation clips or shape keys made in Blender. Too heavy for a 1 mm
travel, and it would need the model edited.

### Pressed buttons also glow bright yellow

Motion alone turned out not to be enough. Checked in the browser, the first values
(0.8 mm, 6°) registered in pixel diffs but could hardly be seen: from the default,
nearly head-on camera, a sink points almost straight at the viewer, and the D-pad's
flat, evenly lit material hides a tilt. So on top of the somewhat larger travel above,
a pressed button gets a bright yellow **emissive** tint (`#ffd400`), eased with the same
τ as the motion, so it fades in and out with the press instead of snapping.

- Emissive rather than shifting `color`, because it adds light on top of the
  material's own colour. The red A/B buttons, the grey Start/Select and the near-black
  D-pad all turn clearly yellow, which a blend of each base colour toward yellow would
  not manage evenly.
- A and B share one glTF material, and so do Start and Select, so each pressable node
  gets its **own clone** of its material on load. Without that, pressing A would light
  B as well.
- The D-pad glows as one piece whenever any direction is held; which way it tilts
  still shows the direction.

*Alternatives*: exaggerating the motion alone (it still reads weakly head-on, and a
D-pad tilt much past 8° pushes the pressed arm's tip below the body's surface), or
an outline or post-process highlight (more machinery than a material property).

### Keeping OrbitControls and the rocking out of the way

The page's `pointerdown` listener is registered on the canvas **before**
`OrbitControls` is constructed, so it runs first. If it hits a button, it sets
`controls.enabled = false`, which `OrbitControls` checks on its own `pointerdown`. When
the last button-holding pointer lifts, `enabled` goes back to `true`. While any button
is held, the camera is fixed, including for a second finger on the background (the
spec allows this).

The rocking uses its own phase accumulator, which advances only while nothing is held
by a pointer. Today the angle is computed from `performance.now()` directly, so a pause
would jump when it resumes.

Hover: on `pointermove` with `pointerType === 'mouse'`, raycast at most once per
animation frame and set `canvas.style.cursor` to `pointer` or `''`.

### File layout and what the page shows

- `docs/src/scripts/threejs-buttons.ts` (new, pure, no three.js import): the node-name
  table, `dpadDirections(x, z, halfWidth)`, and the union-and-diff helper.
- `docs/src/scripts/threejs-example.ts`: raycasting, pointer and event wiring,
  animation.
- `threejs.astro` imports the new file with `?raw` and shows it in a second `<Code>`
  block, so the source shown is still the source running.

## Risks / Trade-offs

- [Releasing a pointer releases a button the keyboard also holds: `GameKoi` keeps one
  held set, not one per source] → Accepted. Holding the same button with two devices
  at once is an edge case, and the next key repeat does not re-press (`keydown`
  autorepeat is collapsed). Fixing it would need the package to track presses per
  source, which is out of scope.
- [Turning `controls.enabled` off in the middle of an orbit gesture (orbiting with one
  finger, then touching a button with a second) may leave `OrbitControls` with a
  pointer it never sees lifted] → Check by hand on a touchscreen. If it sticks, only
  disable controls when no orbit pointer is active.
- [~1 cm buttons are small targets on a phone] → Listed as a non-goal. Measure first,
  and add invisible hit meshes only if needed.
- [The docs site has no test runner, so the pure module is not unit-tested] → Keep it
  small and pure, and verify by hand. Adding a test toolchain to the docs for one
  example is not worth it.
- [Renaming a button node in Blender breaks the mapping] → The load-time check
  reports the missing name in the page's status line.

## Migration Plan

Docs-only. It ships with the next docs deploy (GitHub Pages on push to `main`, and
readthedocs). Rolling back means reverting the commit. No package release is needed:
the published `game-koi` `^0.8.0` already has `press`, `release` and `on`.
