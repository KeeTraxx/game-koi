# docs-threejs-example Specification

## Purpose

The docs site's Three.js example: a 3D Game Boy model whose screen shows the running
emulator and whose buttons can be pressed with a pointer, showing that `game-koi` can
drive and be driven by a UI other than a plain canvas.

## Requirements

### Requirement: Pointer presses a model button
Pressing a pointer down on the A, B, Start or Select button of the 3D model SHALL
press the matching Game Boy button, and releasing that pointer SHALL release it.

#### Scenario: Clicking A
- **GIVEN** a ROM is running
- **WHEN** the user presses the mouse button over the model's A button
- **THEN** the emulator sees A held
- **AND WHEN** the user releases the mouse button
- **THEN** the emulator sees A released

#### Scenario: Pointer down on the body, not a button
- **WHEN** the user presses a pointer on the model somewhere other than a button, or
  on the empty background
- **THEN** no Game Boy button is pressed

### Requirement: Release does not depend on where the pointer ends up
A button pressed by a pointer SHALL be released when that pointer is lifted or
cancelled, wherever the pointer is at that moment.

#### Scenario: Dragging off the button
- **GIVEN** the user has pressed the model's B button with a pointer
- **WHEN** the pointer moves off the model and is then lifted
- **THEN** B is released

#### Scenario: Pointer cancelled
- **GIVEN** a touch is holding a model button
- **WHEN** the browser cancels that touch
- **THEN** the button is released

### Requirement: Simultaneous pointers
Each active pointer SHALL hold its own button independently, so several model
buttons can be held at once and lifting one pointer releases only that pointer's
buttons.

#### Scenario: A and B together on a touchscreen
- **WHEN** one finger touches the A button and a second finger touches the B button
- **THEN** A and B are both held
- **AND WHEN** the first finger lifts
- **THEN** A is released and B stays held

### Requirement: D-pad direction from the hit point
The D-pad SHALL be one pressable control whose direction comes from where on the
pad the pointer lands relative to its centre: an arm gives that direction, and a
point between two arms gives both directions.

#### Scenario: Pressing the up arm
- **WHEN** the user presses on the upper arm of the D-pad
- **THEN** up is held and no other direction is

#### Scenario: Pressing a corner
- **WHEN** the user presses between the right and down arms
- **THEN** right and down are both held

#### Scenario: Pressing the centre
- **WHEN** the user presses on the D-pad's centre, where no direction dominates
- **THEN** no direction is held

### Requirement: Direction is fixed for the length of a press
The directions a D-pad press selects SHALL stay the same until that pointer is
released; moving the pointer while held SHALL NOT change them.

#### Scenario: Sliding while held
- **GIVEN** the user has pressed the D-pad's left arm
- **WHEN** the pointer slides over to the right arm without lifting
- **THEN** left stays held and right is not pressed

### Requirement: Model mirrors the held buttons from every source
Each model button SHALL look pressed exactly while the emulator holds it, whether
the press came from a pointer, the keyboard, or a gamepad. Face, Start and Select
buttons sink into the body; the D-pad tilts toward the held direction(s).

#### Scenario: Keyboard press animates the model
- **GIVEN** a ROM is running
- **WHEN** the user holds the keyboard key mapped to A
- **THEN** the model's A button is shown pressed in
- **AND WHEN** the key is released
- **THEN** the A button returns to rest

#### Scenario: D-pad tilts toward a diagonal
- **WHEN** up and left are both held
- **THEN** the D-pad is shown tilted toward its upper-left corner

#### Scenario: Loading another ROM resets the model
- **GIVEN** buttons are held
- **WHEN** a different ROM is loaded
- **THEN** every model button returns to rest

### Requirement: Feedback before a ROM is loaded
Before any ROM is loaded, pressing a model button SHALL still show it pressed for as
long as the pointer holds it, and SHALL NOT produce an error.

#### Scenario: Clicking with no ROM
- **GIVEN** no ROM has been loaded
- **WHEN** the user presses and releases the model's Start button
- **THEN** the button sinks and returns, and the page shows no error

### Requirement: Button presses do not move the view
A pointer that starts on a model button SHALL NOT orbit or zoom the camera while it is
held, and the model's idle rocking SHALL pause while any pointer holds a button. While
no pointer holds a button, a pointer that starts anywhere else SHALL control the camera
as before.

#### Scenario: Holding a button while dragging
- **WHEN** the user presses the A button and drags
- **THEN** the camera does not move and the model does not rock

#### Scenario: Orbiting from the background
- **WHEN** the user presses on the background and drags
- **THEN** the camera orbits as it does today

### Requirement: Hover affordance
With a mouse, the cursor SHALL become a pointer while it is over a pressable model
button, and SHALL show the default cursor elsewhere.

#### Scenario: Hovering a button
- **WHEN** the mouse moves over the Select button
- **THEN** the cursor is a pointer
- **AND WHEN** it moves onto the body
- **THEN** the cursor returns to the default
