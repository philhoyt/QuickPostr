/**
 * Extension values: reading them safely and turning them into request fields.
 *
 * A companion's `initialValue`, `isEmpty` and `serialize` run inside the
 * composer's own call stack, where an error boundary cannot help. Every call
 * goes through `guarded()`, so a throwing companion costs itself its value and
 * a console line, never the user their post.
 */

const FAILED = Symbol( 'quickpostr-extension-call-failed' );

/**
 * Call one of an extension's functions, swallowing a throw.
 *
 * @param {Object} extension The registry record.
 * @param {string} method    'initialValue', 'isEmpty' or 'serialize'.
 * @param {Array}  args      Arguments for the call.
 * @return {unknown} The result, or FAILED.
 */
function guarded( extension, method, args ) {
	try {
		return extension[ method ]( ...args );
	} catch ( error ) {
		// eslint-disable-next-line no-console
		console.error(
			`QuickPostr: extension "${ extension.name }" ${ method }() threw`,
			error
		);
		return FAILED;
	}
}

/**
 * An extension's starting value, null if its initialValue() throws.
 *
 * @param {Object} extension
 * @return {unknown} The initial value.
 */
export function initialValueFor( extension ) {
	const value = guarded( extension, 'initialValue', [] );
	return value === FAILED ? null : value;
}

/**
 * The current value for an extension, seeded or not.
 *
 * A registration that lands in the same tick as a render or a submit can be
 * in the list before the composer has stored its initial value; falling back
 * to initialValue() means nobody ever sees undefined.
 *
 * @param {Object[]} extensions The registry list.
 * @param {Object}   extValues  Values keyed by extension name.
 * @param {string}   name       Extension name.
 * @return {unknown} The value, or null for an unknown name.
 */
export function valueFor( extensions, extValues, name ) {
	if ( Object.prototype.hasOwnProperty.call( extValues, name ) ) {
		return extValues[ name ];
	}
	const extension = extensions.find( ( ext ) => ext.name === name );
	return extension ? initialValueFor( extension ) : null;
}

/**
 * Seed values for extensions that have none yet.
 *
 * @param {Object[]} extensions
 * @param {Object}   extValues
 * @return {Object} The same object when nothing was missing, otherwise a copy.
 */
export function seedValues( extensions, extValues ) {
	let next = null;
	for ( const extension of extensions ) {
		if (
			! Object.prototype.hasOwnProperty.call( extValues, extension.name )
		) {
			next = next ?? { ...extValues };
			next[ extension.name ] = initialValueFor( extension );
		}
	}
	return next ?? extValues;
}

/**
 * Values after a successful post: persistent ones kept, the rest reset.
 *
 * @param {Object[]} extensions
 * @param {Object}   extValues
 * @return {Object} The new values.
 */
export function resetValues( extensions, extValues ) {
	const next = { ...extValues };
	for ( const extension of extensions ) {
		if ( ! extension.persist ) {
			next[ extension.name ] = initialValueFor( extension );
		}
	}
	return next;
}

/**
 * The `quickpostr_ext` request field for the current mode.
 *
 * Extensions not active in this mode, empty values, and values whose
 * serialize() throws are left out. With nothing to send the result is `{}`,
 * so the key is absent from the request rather than an empty object, which
 * would still invoke the server-side update callback.
 *
 * @param {Object[]} extensions
 * @param {Object}   extValues
 * @param {string}   mode       'status', 'photo', 'video' or 'link'.
 * @return {Object} `{ quickpostr_ext: { name: serialized } }` or `{}`.
 */
export function collectExtensionFields( extensions, extValues, mode ) {
	const fields = {};

	for ( const extension of extensions ) {
		if ( ! extension.modes.includes( mode ) ) {
			continue;
		}
		const value = valueFor( extensions, extValues, extension.name );
		const empty = guarded( extension, 'isEmpty', [ value ] );
		if ( empty === FAILED || empty ) {
			continue;
		}
		const serialized = guarded( extension, 'serialize', [ value ] );
		if ( serialized === FAILED || serialized === undefined ) {
			continue;
		}
		fields[ extension.name ] = serialized;
	}

	return Object.keys( fields ).length ? { quickpostr_ext: fields } : {};
}

/**
 * Whether a standalone extension has a value that will be sent in this mode.
 *
 * This is what lets a status go out with no text. It is decided from the
 * request field itself, not from isEmpty() alone: a value whose serialize()
 * throws is never sent, and the server only accepts an empty post that
 * arrives with a standalone extension's key.
 *
 * @param {Object[]} extensions
 * @param {Object}   extValues
 * @param {string}   mode       'status', 'photo', 'video' or 'link'.
 * @return {boolean} True when the post may be submitted without text.
 */
export function hasStandaloneValue( extensions, extValues, mode ) {
	const sent =
		collectExtensionFields( extensions, extValues, mode ).quickpostr_ext ??
		{};

	return extensions.some(
		( extension ) =>
			extension.standalone &&
			Object.prototype.hasOwnProperty.call( sent, extension.name )
	);
}
