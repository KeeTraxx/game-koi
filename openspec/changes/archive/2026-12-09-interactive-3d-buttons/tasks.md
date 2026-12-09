# Tasks

## 1. Pure button logic (`docs/src/scripts/threejs-buttons.ts`)

- [x] 1.1 Add the node-name → `Button` table (`A-Button`, `B-Button`, `Start-Button`, `Select-Button`) and the `DPad` name, importing `Button` with `import type` from `game-koi` so the module has no runtime imports. Verify `just build-docs` succeeds.
- [x] 1.2 Implement `dpadDirections(x, z, halfWidth)`: a dead zone of ~20% of half-width, then 8 sectors of 45° centred on the arms (up = −z, right = +x), with corners returning two directions. Verify by evaluating it in a throwaway `node --experimental-strip-types` one-liner on the arm centres, the four corners and the origin, and check the results match the spec's D-pad scenarios.
- [x] 1.3 Implement the union-and-diff helper (per-pointer button sets in, `{ press, release }` out). Verify the same way: two pointers on A, lift one, and A is not released.

## 2. Hit-testing and pressing (`threejs-example.ts`)

- [x] 2.1 On model load, look up all five button nodes, report any missing name in `#status` (as for `Display`), and record each node's rest `position` and the D-pad's rest `quaternion` and half-width (from its bounding box in local space). Verify: renaming a lookup string temporarily shows the error.
- [x] 2.2 Register a `pointerdown` listener on the scene canvas **before** `OrbitControls` is constructed: raycast against the whole model, use the nearest hit only, map it to buttons (the D-pad via `worldToLocal` + `dpadDirections`), store them per `pointerId`, call `setPointerCapture`, and set `controls.enabled = false`. Verify in the browser that clicking A while a ROM runs presses A in-game, and that clicking the body or background presses nothing.
- [x] 2.3 Handle `pointerup` and `pointercancel`: drop that pointer's set, apply the diff via `koi.press`/`koi.release` (skip when `koi` is null), and re-enable controls once no pointer holds a button. Verify that dragging off the model before lifting still releases, and that the camera orbits again afterwards.
- [x] 2.4 Drop all pointer holds when `GameKoi.create` or `loadRom` runs. Verify that holding Start while loading a second ROM leaves nothing stuck afterwards.

## 3. Visual feedback

- [x] 3.1 Keep the visual held set: from the `pressed` snapshot in `koi.on('press'/'release')` once `koi` exists, and from the pointer union before that. Verify that holding the A key on the keyboard sinks the 3D A button, and that clicking Start with no ROM loaded animates it without an error.
- [x] 3.2 Each frame, ease the A/B/Start/Select nodes toward `rest.y − ~1.1 mm`, and the D-pad toward a ~8° tilt in the summed held direction plus a ~0.3 mm sink, using `1 − exp(−dt/τ)` with τ ≈ 25 ms. Fade a bright yellow emissive glow in and out with the same easing, on a per-node clone of each material. Verify by eye that a diagonal tilts the pad toward the corner, that a pressed button glows and stays visible above the body, that pressing A does not light B (they share a glTF material), and that the speed looks the same at 60 and 120 Hz if both are available.
- [x] 3.3 Replace the `performance.now()`-based rock with a phase accumulator that stops while any pointer holds a button. Verify that holding a button freezes the rocking and that letting go resumes it without a jump.
- [x] 3.4 Add the mouse hover cursor (`pointer` over a button, default elsewhere), raycasting at most once per frame. Verify by hovering each button and the body.

## 4. Page content (`docs/src/pages/examples/threejs.astro`)

- [x] 4.1 Import `threejs-buttons.ts?raw` and show it in a second `<Code>` block. Add a short paragraph on clicking and tapping the buttons, and on how the model mirrors keyboard and gamepad presses through the `press`/`release` events. Write any links relative. Verify the page renders both code blocks.

## 5. Integration checks

- [x] 5.1 Run `cd docs && READTHEDOCS_CANONICAL_URL="https://game-koi.readthedocs.io/en/latest/" npm run build` and confirm the build passes and the Three.js page has no root-absolute asset or link paths.
- [x] 5.2 On a touchscreen (or devtools touch emulation with multitouch), confirm that A+B held together and the D-pad plus A both work, that lifting one finger releases only its button, and check the design's risk: start an orbit with one finger, then touch a button with a second, and confirm the controls do not stick.

## Workflow follow-up

- Archive the change after it is reviewed and merged.
