# Proposal

## Why

The Three.js docs example puts a live game on a 3D Game Boy's screen, but the model's
buttons are just for show: you can only play with the keyboard, and on a phone with no
keyboard you can't play at all. The model already has a separate node, with its own
origin, for each button (`A-Button`, `B-Button`, `Start-Button`, `Select-Button`,
`DPad`), so making them clickable is mostly page code, not modelling work. It also
shows something useful to integrators: the package's `press`/`release` API and its
button events can drive a UI other than a canvas.

## What Changes

- On the Three.js example page, clicking or tapping a button on the 3D model presses
  the matching Game Boy button, and letting go releases it. Multitouch works, so A and
  B or a D-pad direction plus a face button can be held together.
- The D-pad stays one mesh. The direction (diagonals included) comes from where on
  the pad the pointer hit.
- The 3D buttons move to show whether they are pressed: face, Start and Select buttons
  sink in, and the D-pad tilts toward the pressed direction. The motion follows the
  emulator's button state, whatever the source, so keyboard and gamepad presses
  animate the model too.
- A pointer that starts on a button does not orbit the camera or rock the model while
  it is held. Hovering a button shows a pointer cursor.
- The page's explanatory text and shown source cover the new behaviour.
- **Not changing**: the `game-koi` npm package, `gb_model.blend`, `export.py`, and
  `gb_model.glb`. The model is used exactly as it is exported today.

## Capabilities

### New Capabilities

- `docs-threejs-example`: the Three.js integration example on the docs site — the
  rendered model with the live screen, and (new here) its interactive buttons.

### Modified Capabilities

<!-- None: there are no existing specs in this project. -->

## Impact

- `docs/src/scripts/threejs-example.ts`: pointer handling, raycasting, wiring to the
  `GameKoi` button events, and button animation.
- A new sibling module in `docs/src/scripts/` for the pure hit-to-button logic (node
  name lookup, D-pad direction), shown on the page next to the main script.
- `docs/src/pages/examples/threejs.astro`: prose describing the interaction, and a
  second `<Code>` block for the new module.
- No new dependencies: `three` (`Raycaster`) and `game-koi` (`press`, `release`,
  `on`) already provide everything needed.
- The docs use the **published** `game-koi` (`^0.8.0`), which already has
  `press`/`release` and the `press`/`release` events, so no release is needed first.
