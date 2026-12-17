export const TILE_WIDTH = 64;
export const TILE_HEIGHT = 32;

export const MAX_PLAYERS = 6;
/** The human's player id (PlayerManager gives the human id 1; AIs follow from 2). */
export const HUMAN_PLAYER_ID = 1;

export const GAME_WIDTH = 1280;
export const GAME_HEIGHT = 720;

export const MIN_ZOOM = 0.5;
export const MAX_ZOOM = 2.0;

export const CAMERA_EDGE_MARGIN = 5;
export const CAMERA_SPEED = 600;
/** World pixels the camera bounds reach past the map's tile-centre box (a save's camera must lie inside). */
export const CAMERA_BOUNDS_PADDING = 200;

/** Performance budget (CLAUDE.md §10): A* searches per 60 Hz frame; the rest wait in queue. */
export const PATHFINDS_PER_FRAME = 5;
/** The frame length PATHFINDS_PER_FRAME refers to (ms). */
export const PATHFIND_FRAME_MS = 1000 / 60;
/** In the game a long frame earns at most this many searches (headless steps are not capped). */
export const PATHFINDS_MAX_PER_TICK = 2 * PATHFINDS_PER_FRAME;

/**
 * Art painted during play instead of behind the loading card (age-2/3
 * wall pieces, scenes/game/artLoadPlan.ts): first job this long after the
 * game starts, at most one job every BACKGROUND_ART_EVERY_FRAMES frames,
 * and only in a frame whose own work so far is under the given ms.
 */
export const BACKGROUND_ART_START_DELAY_MS = 1500;
export const BACKGROUND_ART_EVERY_FRAMES = 2;
export const BACKGROUND_ART_MAX_FRAME_WORK_MS = 5;
/** Paced frames skipped as busy before one runs a job anyway (~1 s at 60 Hz with EVERY_FRAMES 2). */
export const BACKGROUND_ART_FORCE_AFTER_FRAMES = 30;

/** Autosave to the 'auto' slot every this much game time (CLAUDE.md §5.4: 5 minutes). */
export const AUTOSAVE_INTERVAL_MS = 300_000;
/** Manual save slots (save:1 … save:SAVE_SLOTS), besides save:auto. */
export const SAVE_SLOTS = 5;

/** Save sharing (M10): the largest JSON file an import accepts (a 128×128, 6-player save is ~0.5 MB). */
export const SAVE_SHARE = { maxBytes: 16 * 1024 * 1024 } as const;
/** Records the local match log keeps (the oldest goes first, M7 Decision 11). */
export const MATCH_LOG_CAP = 200;
/** Matches the statistics screen lists, newest first. */
export const RECENT_MATCHES = 50;

/** Camera pan keys before any remapping ({ KeyboardEvent.code, keycap label }), in up / down / left / right order. */
export const DEFAULT_PAN_KEYS = {
  panUp: { code: 'KeyW', label: 'W' },
  panDown: { code: 'KeyS', label: 'S' },
  panLeft: { code: 'KeyA', label: 'A' },
  panRight: { code: 'KeyD', label: 'D' },
} as const;
/** The command keys before any remapping (M7): none clashes with the pan keys. Tab is reserved for anything else. */
export const DEFAULT_COMMAND_KEYS = {
  home: { code: 'KeyH', label: 'H' },
  scorePanel: { code: 'Tab', label: 'Tab' },
  villagerPanel: { code: 'KeyV', label: 'V' },
  techTree: { code: 'KeyT', label: 'T' },
  deleteBuilding: { code: 'Delete', label: 'Delete' },
  /** M25: selects the next idle villager. */
  idleVillager: { code: 'Period', label: '.' },
  /** M26: arms an attack-move; the next select click on the map sends the selected fighters there. */
  attackMove: { code: 'KeyQ', label: 'Q' },
  /** M26: the selected own units drop every order and stand. */
  stop: { code: 'KeyX', label: 'X' },
  /** M27: arms a patrol; the next select click on the map sends the selected fighters back and forth. */
  patrol: { code: 'KeyP', label: 'P' },
  /** M29: centres the camera on the latest attack alert (again: the one before). */
  alertJump: { code: 'KeyZ', label: 'Z' },
  /** M31: steps the match speed (1× → 1,5× → 2× → 1×). */
  speed: { code: 'Comma', label: ',' },
} as const;
/** Batch training (M32): Shift + a train button (click or hotkey) queues up to `size` units, one by one. */
export const TRAIN_BATCH = { size: 5 } as const;
/**
 * The command panel's hotkeys (M30), one per button in grid order. A button
 * keeps its place's key; one the player bound to a command stays the
 * command's and that button goes without. WASD, the command keys and Y/Z
 * (swapped between QWERTY and QWERTZ) are left out.
 */
export const COMMAND_HOTKEYS: readonly string[] = [
  'KeyE', 'KeyR', 'KeyF', 'KeyG', 'KeyC', 'KeyB', 'KeyU', 'KeyI', 'KeyO', 'KeyJ', 'KeyK', 'KeyL', 'KeyN', 'KeyM',
];
/**
 * Self-defence and attack-move (M26): the human's idle fighters look for a
 * visible enemy unit within max(range, `radius`) tiles every `scanMs`; a
 * fight that drags them more than `leash` tiles from where it began is
 * dropped (no new look for `leashCooldownMs` after it is back), and so is one
 * that has not moved the unit nor brought it in range for `stallMs` (a
 * target it can never reach), or that turned into a breach of a building.
 * The defensive stance (M27) looks within max(range, `defensiveRadius`) and
 * gives up beyond `defensiveLeash` tiles; stand-ground only within range.
 * An idle villager (M35) answers an enemy unit within `villagerRadius`
 * tiles and gives up beyond `villagerLeash` tiles.
 */
export const AUTO_ENGAGE = {
  scanMs: 500,
  radius: 5,
  leash: 8,
  leashCooldownMs: 2000,
  stallMs: 3000,
  defensiveRadius: 2,
  defensiveLeash: 3,
  villagerRadius: 2,
  villagerLeash: 3,
} as const;
/** Shift-queued move waypoints (M26): at most `max` queued after the current move. */
export const WAYPOINTS = { max: 8 } as const;
/**
 * Control groups (M25): Ctrl+Digit1..9 saves, Shift+digit adds, the digit
 * recalls; the same digit again within `doubleTapMs` centres the camera.
 * No size cap: the selection has none either.
 */
export const CONTROL_GROUPS = { count: 9, doubleTapMs: 400 } as const;

/** Select by type (M28): two select clicks on the same entity within this many ms pick every own one of its type on screen. */
export const SELECTION = { doubleClickMs: 350 } as const;

/**
 * Attack alerts (M29, real time): the human's unit or building losing hp
 * farther than `distanceTiles` from the camera centre raises one, unless one
 * was raised within `zoneTiles` in the last `zoneCooldownMs`, or any in the
 * last `minGapMs`. Its minimap ring pulses for `pingMs`; the jump key steps
 * through the newest `history` alerts younger than `keepMs`.
 */
export const ALERTS = {
  distanceTiles: 10,
  zoneTiles: 12,
  zoneCooldownMs: 20_000,
  minGapMs: 3000,
  pingMs: 4000,
  history: 5,
  keepMs: 60_000,
} as const;

/** Shift-placed sites a villager queues after its current build (M28). */
export const BUILD_QUEUE = { max: 8 } as const;
/** Controls before any change: the left click with Ctrl gives a command, and the wheel tells a trackpad from a mouse. */
export const DEFAULT_CONTROLS = { commandGesture: 'ctrl', scrollMode: 'auto' } as const;
/** Mouse-wheel / pinch zoom: factor exp(-deltaY * rate), at most one wheel notch (WHEEL_ZOOM_STEP) per event. */
export const WHEEL_ZOOM_RATE = 0.01;
export const WHEEL_ZOOM_STEP = 1.1;
/** A pixel-mode wheel delta below this (with no deltaX and an integer value) still reads as a trackpad in 'auto'. */
export const TRACKPAD_DELTA_MAX = 40;
/** The fixed secondary camera pan (always active, never remappable). */
export const ARROW_PAN_CODES = { panUp: 'ArrowUp', panDown: 'ArrowDown', panLeft: 'ArrowLeft', panRight: 'ArrowRight' } as const;
/** Fixed secondary command keys (always active, never remappable): a MacBook's delete key sends Backspace. */
export const SECONDARY_COMMAND_CODES = { deleteBuilding: 'Backspace' } as const;
/**
 * Keys no action can be bound to: Esc (pause), the arrows (fixed pan), Backspace (fixed second delete key), focus / form keys, modifiers, the dev
 * overlay, the lock keys (macOS sends CapsLock's keyup only on toggle-off: a sticky pan) and keys with no code.
 */
export const RESERVED_KEY_CODES: readonly string[] = [
  'Escape',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Tab',
  'Enter',
  'Space',
  'ShiftLeft',
  'ShiftRight',
  'ControlLeft',
  'ControlRight',
  'AltLeft',
  'AltRight',
  'MetaLeft',
  'MetaRight',
  'Backspace',
  'Backquote',
  'F9',
  'CapsLock',
  'NumLock',
  'ScrollLock',
  'Unidentified',
  '',
];
/** Default volume per channel (0..100). */
export const DEFAULT_VOLUMES = { master: 80, music: 60, sfx: 80, notifications: 80 } as const;
