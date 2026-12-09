// The part of the Three.js example that decides *which* Game Boy buttons a pointer is
// holding. Nothing in here knows about three.js, the DOM or the emulator: hit
// information goes in, button names come out. That keeps the main script about
// plumbing, and keeps these decisions readable on their own.
//
// `import type` is erased at build time, so this module has no runtime imports.
import type { Button } from 'game-koi';

/**
 * The model's button nodes, by the names they have in gb_model.blend. The D-pad is
 * absent on purpose: it is one mesh with four directions, so which button it means
 * depends on where it was hit — see {@link dpadDirections}.
 */
export const BUTTON_NODES = {
	'A-Button': 'a',
	'B-Button': 'b',
	'Start-Button': 'start',
	'Select-Button': 'select',
} as const satisfies Record<string, Button>;

export const DPAD_NODE = 'DPad';

/**
 * Fraction of the pad's half-width around its centre that selects nothing. A real
 * D-pad's centre is a pivot: pressing it straight down rocks it nowhere.
 */
const DEAD_ZONE = 0.2;

/**
 * The eight 45-degree sectors around the pad, counter-clockwise from "right". Each is
 * centred on its direction, so an arm owns +-22.5 degrees around itself and the
 * corners between the arms press both neighbours — which is what a real rocker does
 * when you push it at a diagonal.
 */
const SECTORS: readonly (readonly Button[])[] = [
	['right'],
	['up', 'right'],
	['up'],
	['up', 'left'],
	['left'],
	['down', 'left'],
	['down'],
	['down', 'right'],
];

/**
 * Directions held by a press at `(x, z)` on the D-pad, in the pad's own local frame
 * (metres, origin at the pad's centre). The model is lying on its back in Blender,
 * so after the glTF exporter's Z-up -> Y-up conversion the pad's face is the XZ plane
 * and the device's "up" — towards the screen — is **-z**. Right is +x.
 */
export function dpadDirections(x: number, z: number, halfWidth: number): Button[] {
	if (Math.hypot(x, z) < DEAD_ZONE * halfWidth) return [];
	// atan2 wants "up" positive, hence -z. The angle runs -pi..pi from +x.
	const angle = Math.atan2(-z, x);
	const sector = (Math.round(angle / (Math.PI / 4)) + 8) % 8;
	return [...SECTORS[sector]];
}

/**
 * Turns "what each pointer is holding" into presses and releases.
 *
 * The emulator has one joypad, so what it should see held is the *union* over every
 * pointer. Comparing that union with the previous one — rather than pressing and
 * releasing per pointer — is what stops a lifted finger releasing a button another
 * finger is still on.
 */
export function diffHeld(
	previous: ReadonlySet<Button>,
	holds: Iterable<readonly Button[]>,
): { next: Set<Button>; press: Button[]; release: Button[] } {
	const next = new Set<Button>();
	for (const buttons of holds) for (const b of buttons) next.add(b);
	return {
		next,
		press: [...next].filter((b) => !previous.has(b)),
		release: [...previous].filter((b) => !next.has(b)),
	};
}
