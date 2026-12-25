/**
 * Companion extension registry.
 *
 * Builds to the `quickpostr-extensions` script handle, which the composer view
 * script depends on and every companion script lists as a dependency. It
 * loads before both, so a companion can register whether its script runs
 * before or after the composer mounts: the composer subscribes to this store
 * and re-renders when a registration lands.
 *
 * Nothing here touches React. The composer reads `getExtensions()` through
 * `useSyncExternalStore`, which needs the snapshot to be the same array
 * between registrations, so the sorted list is rebuilt only when it changes.
 */

const NAME_PATTERN = /^[a-z0-9-]+$/;
const ALL_MODES = [ 'status', 'photo', 'video', 'link' ];

const extensions = new Map();
const listeners = new Set();
let snapshot = [];
let order = 0;

/**
 * Report a rejected registration without throwing: a companion's mistake must
 * never stop the composer, or another companion, from loading.
 *
 * @param {string} name
 * @param {string} reason
 */
function reject( name, reason ) {
	// eslint-disable-next-line no-console
	console.warn(
		`QuickPostr: extension "${ name }" not registered: ${ reason }`
	);
	return false;
}

/**
 * Fill in the optional parts of a definition.
 *
 * @param {string} name
 * @param {Object} definition
 * @return {Object} The stored extension record.
 */
function normalize( name, definition ) {
	const modes = Array.isArray( definition.modes )
		? definition.modes.filter( ( mode ) => ALL_MODES.includes( mode ) )
		: ALL_MODES;

	return {
		name,
		label: typeof definition.label === 'string' ? definition.label : name,
		priority: Number.isFinite( definition.priority )
			? definition.priority
			: 50,
		order: order++,
		modes,
		initialValue:
			typeof definition.initialValue === 'function'
				? definition.initialValue
				: () => null,
		isEmpty:
			typeof definition.isEmpty === 'function'
				? definition.isEmpty
				: ( value ) =>
						value === null || value === undefined || value === '',
		serialize:
			typeof definition.serialize === 'function'
				? definition.serialize
				: ( value ) => value,
		persist: definition.persist === true,
		standalone: definition.standalone === true,
		chip: typeof definition.chip === 'function' ? definition.chip : null,
		tray: typeof definition.tray === 'function' ? definition.tray : null,
	};
}

function rebuildSnapshot() {
	snapshot = Array.from( extensions.values() ).sort(
		( a, b ) => a.priority - b.priority || a.order - b.order
	);
	listeners.forEach( ( listener ) => listener() );
}

/**
 * Register an extension.
 *
 * @param {string} name       Extension name, [a-z0-9-]+. Must match the PHP registration.
 * @param {Object} definition See EXTENSIONS.md.
 * @return {boolean} False, with a console warning, when the definition is rejected.
 */
export function registerExtension( name, definition ) {
	if ( typeof name !== 'string' || ! NAME_PATTERN.test( name ) ) {
		return reject( String( name ), 'the name must match [a-z0-9-]+' );
	}
	if ( extensions.has( name ) ) {
		return reject( name, 'an extension with this name already exists' );
	}
	if ( ! definition || typeof definition !== 'object' ) {
		return reject( name, 'the definition must be an object' );
	}
	if (
		typeof definition.chip !== 'function' &&
		typeof definition.tray !== 'function'
	) {
		return reject( name, 'it needs a chip or a tray component' );
	}

	extensions.set( name, normalize( name, definition ) );
	rebuildSnapshot();
	return true;
}

/**
 * Every registered extension, sorted by priority then registration order.
 *
 * @return {Object[]} The same array until the next registration.
 */
export function getExtensions() {
	return snapshot;
}

/**
 * Be told when the list changes.
 *
 * @param {() => void} listener
 * @return {() => void} Unsubscribe.
 */
export function subscribe( listener ) {
	listeners.add( listener );
	return () => {
		listeners.delete( listener );
	};
}

/**
 * Forget every registration. For tests only; not exposed on window.
 */
export function resetExtensions() {
	extensions.clear();
	order = 0;
	rebuildSnapshot();
}

if ( typeof window !== 'undefined' ) {
	window.quickpostr = Object.freeze( {
		// Additive: a companion checks `apiVersion >= n`, never equality.
		// 2 added the `standalone` flag.
		apiVersion: 2,
		registerExtension,
		getExtensions,
		subscribe,
	} );
}
