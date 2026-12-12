/**
 * Companion extension values, held by the composer root.
 */
import { useState, useEffect, useCallback } from '@wordpress/element';
import { resetValues, seedValues } from '../extensions/collect.js';

/**
 * Values live above the composers, like the title and date, so a chip's state
 * survives a mode switch and every composer can send it. Seeding runs in an
 * effect because a companion may register after mount.
 *
 * @param {Object[]} extensions Registered extensions, from useExtensions().
 * @return {{
 *   extValues: Object,
 *   setExtValue: (name: string, value: unknown) => void,
 *   resetExtValues: () => void,
 * }} The values by extension name, a setter (which also takes an updater
 *    function), and a reset for after a post.
 */
export default function useExtensionValues( extensions ) {
	const [ extValues, setExtValues ] = useState( {} );

	useEffect( () => {
		setExtValues( ( current ) => seedValues( extensions, current ) );
	}, [ extensions ] );

	const setExtValue = useCallback( ( name, value ) => {
		setExtValues( ( current ) => ( {
			...current,
			[ name ]:
				typeof value === 'function' ? value( current[ name ] ) : value,
		} ) );
	}, [] );

	// Extension values never carry over to the next post unless the companion
	// asked to persist.
	function resetExtValues() {
		setExtValues( ( current ) => resetValues( extensions, current ) );
	}

	return { extValues, setExtValue, resetExtValues };
}
