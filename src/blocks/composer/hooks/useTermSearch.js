import { useState, useRef, useCallback } from '@wordpress/element';
import { MIN_SEARCH_CHARS } from '../components/termOptions.js';

/**
 * Delay between the last keystroke and the term search request.
 */
const SEARCH_DEBOUNCE_MS = 250;

/**
 * Debounced term search for TermPicker.
 *
 * Returns { suggestions, searching, searchFor, clearSuggestions } where
 * searchFor( value ) cancels any pending search and, once the value reaches
 * MIN_SEARCH_CHARS, schedules a new one. Below that it abandons any in-flight
 * search so its result cannot land after the field has already dropped back
 * to the popular list.
 *
 * @param {(query: string) => Promise<Array<Object>>} search The taxonomy's search call.
 * @return {Object} Search state and actions.
 */
export default function useTermSearch( search ) {
	const [ suggestions, setSuggestions ] = useState( [] );
	const [ searching, setSearching ] = useState( false );
	const timer = useRef( null );
	// Bumped per search so a slow response can't overwrite a newer one.
	const requestRef = useRef( 0 );

	const searchFor = useCallback(
		( value ) => {
			clearTimeout( timer.current );

			if ( value.trim().length < MIN_SEARCH_CHARS ) {
				requestRef.current += 1;
				setSuggestions( [] );
				setSearching( false );
				return;
			}

			setSearching( true );
			timer.current = setTimeout( async () => {
				const requestId = ( requestRef.current += 1 );
				try {
					const results = await search( value.trim() );
					if ( requestId === requestRef.current ) {
						setSuggestions( results );
					}
				} catch ( _ ) {
				} finally {
					if ( requestId === requestRef.current ) {
						setSearching( false );
					}
				}
			}, SEARCH_DEBOUNCE_MS );
		},
		[ search ]
	);

	const clearSuggestions = useCallback( () => setSuggestions( [] ), [] );

	return { suggestions, searching, searchFor, clearSuggestions };
}
