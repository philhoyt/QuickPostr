import { useState, useRef, useCallback } from '@wordpress/element';
import { forwardGeocode } from './geocode.js';

/**
 * Minimum spacing between geocoding requests.
 *
 * The OSMF Nominatim usage policy caps clients at one request per second and
 * forbids client-side autocomplete outright, so searches are only ever
 * triggered by an explicit action (Enter or the Search button) and never
 * closer together than this.
 */
const MIN_INTERVAL_MS = 1000;

/**
 * Provider-aware forward geocode hook.
 *
 * forwardGeocode() in geocode.js picks the backend from
 * window.quickpostrConfig.geoTagrGeocoding:
 *  - google  → GeoTagr's server-side proxy (/geotagr/v1/geocode), returns up to 5 results
 *  - others  → Nominatim /search, returns up to 5 results
 *
 * search(query, bias) accepts an optional { lat, lng } bias object. When
 * provided and the provider is google, the coordinates are forwarded to the
 * GeoTagr proxy which passes them as a locationBias to the Places API,
 * ensuring results are anchored to the user's GPS location rather than the
 * server's IP.
 *
 * Returns { results, loading, hasSearched, search, clearResults } where:
 *  - search(query, bias?) runs a geocode request, delayed only as far as
 *    needed to respect MIN_INTERVAL_MS since the previous one
 *  - hasSearched becomes true after the first completed search (used to
 *    show "No results found" only after the user has actually searched)
 */
export default function useNominatimSearch() {
	const [ results, setResults ] = useState( [] );
	const [ loading, setLoading ] = useState( false );
	const [ hasSearched, setHasSearched ] = useState( false );
	const timerRef = useRef( null );
	const lastRequestRef = useRef( 0 );

	const search = useCallback( ( query, bias = null ) => {
		clearTimeout( timerRef.current );

		if ( ! query.trim() ) {
			setResults( [] );
			setHasSearched( false );
			return;
		}

		const wait = Math.max(
			0,
			lastRequestRef.current + MIN_INTERVAL_MS - Date.now()
		);

		setLoading( true );
		setHasSearched( false );

		timerRef.current = setTimeout( async () => {
			lastRequestRef.current = Date.now();

			try {
				setResults( await forwardGeocode( query, bias ) );
			} catch ( _ ) {
				setResults( [] );
			} finally {
				setLoading( false );
				setHasSearched( true );
			}
		}, wait );
	}, [] );

	const clearResults = useCallback( () => {
		clearTimeout( timerRef.current );
		setResults( [] );
		setLoading( false );
		setHasSearched( false );
	}, [] );

	return { results, loading, hasSearched, search, clearResults };
}
