import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { GameKoi, type Button } from 'game-koi';
import { BUTTON_NODES, DPAD_NODE, diffHeld, dpadDirections } from './threejs-buttons';
// `?url` has Vite copy the model into the build and hand back its final URL, base path
// included — so it resolves under readthedocs' /en/<version>/ prefix, where a
// hand-written '/models/gb_model.glb' would point at the server root and 404.
import modelUrl from '../assets/gb_model.glb?url';

const sceneCanvas = document.getElementById('scene') as HTMLCanvasElement;
const gbCanvas = document.getElementById('gb') as HTMLCanvasElement;
const romInput = document.getElementById('rom') as HTMLInputElement;
const statusEl = document.getElementById('status') as HTMLElement;

// An unlit DMG screen is pale green, not black — fill it so the model looks like
// hardware that is switched on but has no cartridge, rather than a hole.
const gbCtx = gbCanvas.getContext('2d')!;
gbCtx.fillStyle = '#e0f8d0';
gbCtx.fillRect(0, 0, gbCanvas.width, gbCanvas.height);

// The whole trick: a texture backed by the canvas the emulator draws into.
const screenTexture = new THREE.CanvasTexture(gbCanvas);
// Linear filtering plus mipmaps, which on their own would blur the pixels into mush —
// the screen material's shader below is what keeps them sharp. Plain NearestFilter
// looks crisp in a still, but the screen usually covers fewer device pixels than its
// 160 texels, so nearest sampling picks one texel per pixel more or less at random,
// and as the model rocks that pick changes every frame: the image shimmers and crawls.
// The renderer's `antialias` cannot help — MSAA smooths triangle edges, never texture
// sampling. Regenerating the mip chain every frame is cheap at this size.
screenTexture.magFilter = THREE.LinearFilter;
screenTexture.minFilter = THREE.LinearMipmapLinearFilter;
screenTexture.generateMipmaps = true;
screenTexture.colorSpace = THREE.SRGBColorSpace;
// glTF puts the UV origin top-left, so Blender's exporter flips V and GLTFLoader sets
// flipY = false on every texture it loads. This one does not come from the loader and
// would keep three's default of true — and the game would play upside down.
screenTexture.flipY = false;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x14181c);

const camera = new THREE.PerspectiveCamera(45, 4 / 3, 0.1, 100);
camera.position.set(0, 0.6, 4.2);

const renderer = new THREE.WebGLRenderer({ canvas: sceneCanvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
// Sharper sampling when the screen is seen at an angle, as it is for most of the rock.
screenTexture.anisotropy = renderer.capabilities.getMaxAnisotropy();

scene.add(new THREE.AmbientLight(0xffffff, 1.2));
const key = new THREE.DirectionalLight(0xffffff, 2);
key.position.set(2, 3, 4);
scene.add(key);

// "Sharp bilinear" sampling: pixel art that stays crisp up close and antialiased
// everywhere. Inside a texel the lookup snaps to the texel centre, so it reads as one
// solid colour, exactly like NearestFilter; only across a texel boundary does it blend,
// and only over the width of one screen pixel (`fwidth` is how many texels one screen
// pixel spans). When the screen is small that width exceeds a texel, the snapping
// vanishes, and it degrades into ordinary linear + mipmap filtering, which is the right
// answer there. `textureGrad` hands the hardware the *unsnapped* UV derivatives, since
// the snapped coordinate is flat inside a texel and would fool it into choosing mip 0.
//
// Like MeshBasicMaterial it ignores lights, which keeps the emulator's own colours
// intact instead of letting the key light tint them.
const screen = new THREE.ShaderMaterial({
	uniforms: {
		map: { value: screenTexture },
		texSize: { value: new THREE.Vector2(gbCanvas.width, gbCanvas.height) },
	},
	vertexShader: /* glsl */ `
		varying vec2 vUv;
		void main() {
			vUv = uv;
			gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
		}
	`,
	fragmentShader: /* glsl */ `
		uniform sampler2D map;
		uniform vec2 texSize;
		varying vec2 vUv;
		void main() {
			vec2 texel = vUv * texSize;
			vec2 seam = floor(texel + 0.5);
			vec2 pixelInTexels = max(fwidth(texel), vec2(1e-5));
			texel = seam + clamp((texel - seam) / pixelInTexels, -0.5, 0.5);
			gl_FragColor = textureGrad(map, texel / texSize, dFdx(vUv), dFdy(vUv));
			// The texture is sRGB, so the sample above came back linear; convert to the
			// renderer's output space, which MeshBasicMaterial used to do for us.
			#include <colorspace_fragment>
		}
	`,
});

// The model hangs off a pivot that rocks it left and right, rather than being spun
// or having the camera orbit it: a full turn would spend half its time showing the
// back, which has no screen. Rocking the model instead of the camera also leaves
// OrbitControls entirely to the user, so the two never fight over the camera.
const pivot = new THREE.Group();
scene.add(pivot);
const ROCK_AMPLITUDE = THREE.MathUtils.degToRad(25);
const ROCK_PERIOD_SECONDS = 8;

// --- Pressable buttons -------------------------------------------------------------
//
// Every button on the model is its own node with its own origin, and none is rotated,
// so "into the body" is the same direction for all of them: Blender's -Z, which the
// exporter turns into -Y in the frame each node's `position` lives in. A press is
// therefore just a small negative offset in y. The depths are real-world metres —
// the buttons stand about 1.3 mm proud of the body, so 1.1 mm leaves them just
// showing — and stay correct however the page scales the model, because they are
// applied inside it.
const BUTTON_DEPTH = 0.0011;
// The D-pad rocks rather than sinking: one piece on a central pivot. Its origin sits
// at mid-height, so a pure tilt would lift the far edge out of the body; a small sink
// as well puts the pivot below the pad, where a real rocker's is. Much past 8 degrees
// the pressed arm's tip would dip below the body's surface.
const DPAD_TILT = THREE.MathUtils.degToRad(8);
const DPAD_SINK = 0.0003;
// Time constant of the press animation: each frame covers 1 - exp(-dt/tau) of the
// remaining distance, which looks the same at 60 Hz and 120 Hz.
const PRESS_TAU_SECONDS = 0.025;
// Movement alone barely shows: the camera looks at the buttons nearly head-on, so a
// millimetre of sink points almost straight at it. A pressed button therefore also
// glows. Emissive light is added on top of the material's own colour, so the red,
// grey and near-black buttons all turn the same unmistakable yellow.
const PRESS_GLOW = new THREE.Color('#ffd400');
const PRESS_GLOW_INTENSITY = 0.9;

type Pressable = { node: THREE.Mesh; material: THREE.MeshStandardMaterial; rest: THREE.Vector3 };
const faceButtons = new Map<Button, Pressable>();
let dpad: (Pressable & { restQuaternion: THREE.Quaternion; halfWidth: number }) | null = null;
// The loaded model, once it is in the scene; until then nothing can be pressed.
let loadedModel: THREE.Object3D | null = null;

// What each pointer that went down on a button is holding — decided once, on
// pointerdown, and kept until it lifts. A pointer on the D-pad's dead centre holds
// an empty list but is still here: it is pressing the pad, not orbiting the camera.
const pointerHolds = new Map<number, Button[]>();
// The union of the above, as last sent to the emulator.
let pointerHeld: ReadonlySet<Button> = new Set();
// The emulator's own held set, from its press/release events — which fire for the
// keyboard and gamepad too. Once a ROM is running, this is what the model shows.
let emulatorHeld: ReadonlySet<Button> = new Set();

new GLTFLoader().load(
	modelUrl,
	(gltf) => {
		const model = gltf.scene;
		// The rest of the model keeps the materials it was given in Blender; only the
		// "Display" quad is swapped for the live screen. Its UVs span 0..1 over the one
		// face, so the whole 160x144 frame lands on it with no further mapping.
		const display = model.getObjectByName('Display');
		if (!(display instanceof THREE.Mesh)) throw new Error('model has no "Display" mesh');
		display.material = screen;

		// Modelled lying on its back, screen facing Blender's +Z — which the exporter's
		// Z-up to Y-up conversion turns into three's +Y. A quarter turn about X stands it
		// up facing the camera, with the cartridge slot on top.
		model.rotation.x = Math.PI / 2;

		// Blender works in metres and this is life-size (14.8 cm tall), while the camera
		// and orbit limits below are set up for a body about two units tall. Scale to
		// fit and centre on the origin, which is what OrbitControls circles.
		const box = new THREE.Box3().setFromObject(model);
		const size = box.getSize(new THREE.Vector3());
		model.scale.setScalar(2.2 / size.y);
		box.setFromObject(model);
		model.position.sub(box.getCenter(new THREE.Vector3()));

		// Found by the names they have in Blender, like "Display" above, and checked
		// here so that renaming one there fails loudly instead of leaving a dead button.
		for (const [name, button] of Object.entries(BUTTON_NODES)) {
			faceButtons.set(button, pressable(model, name));
		}
		const pad = pressable(model, DPAD_NODE);
		// The pad's size in its own frame, for the dead zone. Its scale is 1, so the
		// geometry's bounding box is already in metres.
		pad.node.geometry.computeBoundingBox();
		const padSize = pad.node.geometry.boundingBox!.getSize(new THREE.Vector3());
		dpad = {
			...pad,
			restQuaternion: pad.node.quaternion.clone(),
			halfWidth: Math.max(padSize.x, padSize.z) / 2,
		};

		pivot.add(model);
		loadedModel = model;
	},
	undefined,
	(err) => {
		statusEl.textContent = `error loading model: ${err}`;
	},
);

function pressable(root: THREE.Object3D, name: string): Pressable {
	const node = root.getObjectByName(name);
	if (!(node instanceof THREE.Mesh)) throw new Error(`model has no "${name}" mesh`);
	if (!(node.material instanceof THREE.MeshStandardMaterial)) {
		throw new Error(`model's "${name}" does not have a standard (PBR) material`);
	}
	// A and B share one material in the glTF, and so do Start and Select. Each button
	// gets its own copy here, or pressing A would light B up as well.
	const material = node.material.clone();
	material.emissive.copy(PRESS_GLOW);
	material.emissiveIntensity = 0;
	node.material = material;
	return { node, material, rest: node.position.clone() };
}

// Which buttons a pointer at this position would press, or null if it is not on a
// button at all. The ray is tested against the *whole* model and only the nearest
// hit counts, so a button seen through the body — from behind, say — is not pressed.
const raycaster = new THREE.Raycaster();
const ndc = new THREE.Vector2();
function buttonsAt(clientX: number, clientY: number): Button[] | null {
	if (!loadedModel || !dpad) return null;
	const rect = sceneCanvas.getBoundingClientRect();
	ndc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
	raycaster.setFromCamera(ndc, camera);
	const [hit] = raycaster.intersectObject(loadedModel, true);
	if (!hit) return null;
	for (const [button, { node }] of faceButtons) {
		if (hit.object === node) return [button];
	}
	if (hit.object === dpad.node) {
		// Into the pad's own frame: this undoes the page's scale, the quarter turn that
		// stands the model up, and the rocking, leaving metres on the real pad.
		const p = dpad.node.worldToLocal(hit.point.clone());
		return dpadDirections(p.x, p.z, dpad.halfWidth);
	}
	return null;
}

// Sends the change in the pointers' combined held set to the emulator. Before a ROM
// is loaded there is no emulator, and `pointerHeld` alone drives the model.
function applyPointerHolds() {
	const { next, press, release } = diffHeld(pointerHeld, pointerHolds.values());
	pointerHeld = next;
	if (!koi) return;
	for (const b of release) koi.release(b);
	for (const b of press) koi.press(b);
}

// Registered before OrbitControls is constructed, so it runs first on the same
// event: switching the controls off here is what makes their own pointerdown handler
// ignore a press that landed on a button.
sceneCanvas.addEventListener('pointerdown', (event) => {
	const buttons = buttonsAt(event.clientX, event.clientY);
	if (buttons === null) return;
	pointerHolds.set(event.pointerId, buttons);
	// Capture means the matching pointerup comes here wherever the pointer has gone,
	// so dragging off the model before letting go still releases.
	sceneCanvas.setPointerCapture(event.pointerId);
	controls.enabled = false;
	applyPointerHolds();
});

function endPointer(event: PointerEvent) {
	if (!pointerHolds.delete(event.pointerId)) return;
	applyPointerHolds();
	if (pointerHolds.size === 0) controls.enabled = true;
}
sceneCanvas.addEventListener('pointerup', endPointer);
sceneCanvas.addEventListener('pointercancel', endPointer);

// Hover cursor. Raycasting is cheap at this size but pointermove can fire several
// times a frame, so only the latest position is kept and the ray is cast in the
// render loop.
let hoverAt: { x: number; y: number } | null = null;
sceneCanvas.addEventListener('pointermove', (event) => {
	if (event.pointerType === 'mouse') hoverAt = { x: event.clientX, y: event.clientY };
});
sceneCanvas.addEventListener('pointerleave', () => {
	hoverAt = null;
	sceneCanvas.style.cursor = '';
});

// A ROM (re)load starts a machine with an empty joypad, and GameKoi releases
// everything it held. Pointer holds are dropped to match; a finger still physically
// down then lifts into a pointerup that finds nothing to release.
function dropPointerHolds() {
	pointerHolds.clear();
	pointerHeld = new Set();
	controls.enabled = true;
}

// Fades the yellow in or out with the same easing as the motion, so the two read
// as one press rather than a light snapping on ahead of the button.
function glow(material: THREE.MeshStandardMaterial, on: boolean, k: number) {
	const target = on ? PRESS_GLOW_INTENSITY : 0;
	material.emissiveIntensity += (target - material.emissiveIntensity) * k;
}

// Eases every button toward where `held` says it should be.
const pressedOffset = new THREE.Vector3();
const tiltAxis = new THREE.Vector3();
const tilt = new THREE.Quaternion();
function animateButtons(held: ReadonlySet<Button>, dt: number) {
	const k = 1 - Math.exp(-dt / PRESS_TAU_SECONDS);
	for (const [button, { node, material, rest }] of faceButtons) {
		const down = held.has(button);
		pressedOffset.set(0, down ? -BUTTON_DEPTH : 0, 0);
		node.position.lerp(pressedOffset.add(rest), k);
		glow(material, down, k);
	}
	if (!dpad) return;
	// The held directions summed as a vector in the pad's frame (up is -z), so a
	// diagonal tilts toward the corner and opposite directions cancel.
	const x = (held.has('right') ? 1 : 0) - (held.has('left') ? 1 : 0);
	const z = (held.has('down') ? 1 : 0) - (held.has('up') ? 1 : 0);
	if (x === 0 && z === 0) {
		tilt.copy(dpad.restQuaternion);
		pressedOffset.copy(dpad.rest);
	} else {
		// Rotating about (z, 0, -x) carries the point at (x, 0, z) toward -y: the
		// pressed side goes in.
		tiltAxis.set(z, 0, -x).normalize();
		tilt.setFromAxisAngle(tiltAxis, DPAD_TILT).premultiply(dpad.restQuaternion);
		pressedOffset.set(0, -DPAD_SINK, 0).add(dpad.rest);
	}
	// One piece, so it glows whole; the tilt is what shows the direction.
	glow(dpad.material, x !== 0 || z !== 0, k);
	dpad.node.quaternion.slerp(tilt, k);
	dpad.node.position.lerp(pressedOffset, k);
}

const controls = new OrbitControls(camera, sceneCanvas);
controls.enableDamping = true;
controls.minDistance = 2.5;
controls.maxDistance = 8;

function resize() {
	const { clientWidth: w, clientHeight: h } = sceneCanvas;
	if (w === 0 || h === 0) return;
	renderer.setSize(w, h, false);
	camera.aspect = w / h;
	camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(sceneCanvas);
resize();

let lastFrame = performance.now() / 1000;
let rockSeconds = 0;

renderer.setAnimationLoop(() => {
	// GameKoi runs its own requestAnimationFrame loop and repaints the canvas on its
	// own schedule, so there is no callback to hook — re-upload every frame and let
	// the two clocks stay independent. It is a 160x144 texture; the cost is noise.
	screenTexture.needsUpdate = true;
	// Capped so a tab coming back from the background does not take one huge step.
	const now = performance.now() / 1000;
	const dt = Math.min(now - lastFrame, 0.1);
	lastFrame = now;

	// The rock keeps its own clock, which stands still while a finger is on a
	// button: the model should not slide out from under it. Deriving the angle from
	// performance.now() directly, as before, would jump on resume instead.
	if (pointerHolds.size === 0) rockSeconds += dt;
	pivot.rotation.y = ROCK_AMPLITUDE * Math.sin((2 * Math.PI * rockSeconds) / ROCK_PERIOD_SECONDS);

	// Once a ROM runs, the model mirrors the emulator, so keyboard and gamepad presses
	// move it too; before that, the pointers are the only input there is.
	animateButtons(koi ? emulatorHeld : pointerHeld, dt);

	if (hoverAt) {
		sceneCanvas.style.cursor = buttonsAt(hoverAt.x, hoverAt.y) ? 'pointer' : '';
		hoverAt = null;
	}

	controls.update();
	renderer.render(scene, camera);
});

let koi: GameKoi | null = null;

romInput.addEventListener('change', async () => {
	const file = romInput.files?.[0];
	if (!file) return;

	try {
		const rom = new Uint8Array(await file.arrayBuffer());
		if (koi) {
			dropPointerHolds();
			// Releases everything the old machine held, as `release` events — which
			// is what returns the model's buttons to rest.
			koi.loadRom(rom);
		} else {
			// The change event is the user gesture an AudioContext needs.
			const created = await GameKoi.create({
				canvas: gbCanvas,
				rom,
				// The stats panel positions itself from its canvas's bounding rect,
				// which is meaningless when that canvas is hidden.
				overlayKey: null,
			});
			// Holds made before now (or during the await) only ever moved the model;
			// the new machine never saw them pressed.
			dropPointerHolds();
			emulatorHeld = new Set();
			// `pressed` is a snapshot of everything held after the edge, whatever
			// produced it — keyboard, gamepad, or this page's own press/release.
			created.on('press', (e) => (emulatorHeld = e.pressed));
			created.on('release', (e) => (emulatorHeld = e.pressed));
			koi = created;
		}
		statusEl.textContent = `running ${file.name}`;
	} catch (err) {
		statusEl.textContent = `error: ${err}`;
		koi = null;
	}
});
