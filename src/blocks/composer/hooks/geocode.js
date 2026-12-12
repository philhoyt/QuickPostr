/**
 * Provider-aware geocoding requests shared by the location hooks.
 *
 * Reads window.quickpostrConfig.geoTagrGeocoding on every call. GeoTagr's
 * Google setting with a server proxy goes through that proxy, which keeps the
 * API key out of the browser. Every other provider (including Mapbox, which
 * has no browser-safe path) calls OpenStreetMap Nominatim directly.
 */

export const NOMINATIM = 'https://nominatim.openstreetmap.org';

/**
 * Nominatim's usage policy allows one request per second per client. Every
 * caller (search and reverse geocoding, every chip on the page) shares this
 * one clock.
 */
export const NOMINATIM_INTERVAL_MS = 1000;

let nextNominatimSlot = 0;

/**
 * Answers already fetched this page load, keyed by request URL. Repeating a
 * search or re-detecting the same spot costs no request.
 *
 * @type {Map<string, Promise<Object|Array|null>>}
 */
const nominatimCache = new Map();

/**
 * Resolve when this caller may send its Nominatim request, reserving the
 * slot so concurrent callers queue one second apart.
 *
 * @return {Promise<void>} Resolves at the reserved time.
 */
function waitForNominatimSlot() {
	const now = Date.now();
	const at = Math.max( now, nextNominatimSlot );
	nextNominatimSlot = at + NOMINATIM_INTERVAL_MS;
	return new Promise( ( resolve ) => setTimeout( resolve, at - now ) );
}

/**
 * Forget cached answers and the throttle clock. For tests.
 */
export function resetNominatimState() {
	nominatimCache.clear();
	nextNominatimSlot = 0;
}

/**
 * The GeoTagr proxy config when lookups go through it, otherwise null.
 *
 * @return {Object|null} The geoTagrGeocoding config, or null for Nominatim.
 */
export function googleProxyConfig() {
	const geoConfig = window.quickpostrConfig?.geoTagrGeocoding;
	return geoConfig?.provider === 'google' && geoConfig?.proxyUrl
		? geoConfig
		: null;
}

/**
 * Whether lookups go to OpenStreetMap Nominatim.
 *
 * @return {boolean} True when Nominatim answers geocoding requests.
 */
export function usesNominatim() {
	return ! googleProxyConfig();
}

/**
 * GET the GeoTagr proxy with the given params and the REST nonce.
 *
 * @param {Object} geoConfig The proxy config from googleProxyConfig().
 * @param {Object} params    Query params to add to the proxy URL.
 * @return {Promise<Object|Array|null>} The decoded JSON body.
 */
async function fetchProxy( geoConfig, params ) {
	const url = new URL( geoConfig.proxyUrl );
	Object.entries( params ).forEach( ( [ key, value ] ) =>
		url.searchParams.set( key, value )
	);
	const res = await fetch( url.toString(), {
		headers: { 'X-WP-Nonce': geoConfig.nonce ?? '' },
	} );
	return res.json();
}

/**
 * GET a Nominatim endpoint.
 *
 * @param {string} endpoint 'reverse' or 'search'.
 * @param {Object} params   Query params.
 * @return {Promise<Object|Array|null>} The decoded JSON body.
 */
async function fetchNominatim( endpoint, params ) {
	const qs = new URLSearchParams( params );
	const url = `${ NOMINATIM }/${ endpoint }?${ qs }`;

	if ( ! nominatimCache.has( url ) ) {
		const request = waitForNominatimSlot()
			.then( () => fetch( url ) )
			.then( ( res ) => res.json() );
		// A failed lookup is not cached, so a retry asks again.
		request.catch( () => nominatimCache.delete( url ) );
		nominatimCache.set( url, request );
	}

	return nominatimCache.get( url );
}

/**
 * First comma-separated segment of a Nominatim display_name.
 *
 * @param {string} displayName Full display name.
 * @return {string} The leading place segment.
 */
function firstSegment( displayName ) {
	return displayName.split( ',' )[ 0 ].trim();
}

/**
 * Turn coordinates into a place name and address.
 *
 * @param {number} lat Latitude.
 * @param {number} lng Longitude.
 * @return {Promise<{lat: number, lng: number, place: string, address: string}>} The resolved location.
 */
export async function reverseGeocode( lat, lng ) {
	const geoConfig = googleProxyConfig();

	if ( geoConfig ) {
		const data = await fetchProxy( geoConfig, {
			type: 'reverse',
			lat,
			lng,
		} );
		return {
			lat,
			lng,
			place: data?.name || '',
			address: data?.address || '',
		};
	}

	const data = await fetchNominatim( 'reverse', {
		lat,
		lon: lng,
		format: 'json',
	} );
	return {
		lat,
		lng,
		place:
			data.name ||
			( data.display_name ? firstSegment( data.display_name ) : '' ),
		address: data.display_name || '',
	};
}

/**
 * Search for places matching a query, up to five results.
 *
 * @param {string}                          query  The place to search for.
 * @param {{lat: number, lng: number}|null} [bias] Coordinates the Google proxy
 *                                                 passes on as a location bias.
 *                                                 Nominatim ignores it.
 * @return {Promise<Array<{lat: number, lng: number, place: string, address: string}>>} Matching locations.
 */
export async function forwardGeocode( query, bias = null ) {
	const geoConfig = googleProxyConfig();

	if ( geoConfig ) {
		const params = { type: 'forward', query };
		if ( bias?.lat !== undefined && bias?.lng !== undefined ) {
			params.lat = bias.lat;
			params.lng = bias.lng;
		}
		const data = await fetchProxy( geoConfig, params );
		let items = [];
		if ( Array.isArray( data ) ) {
			items = data;
		} else if ( data?.lat !== undefined ) {
			items = [ data ];
		}
		return items.map( ( r ) => ( {
			lat: r.lat,
			lng: r.lng,
			place: r.name || '',
			address: r.address || '',
		} ) );
	}

	const data = await fetchNominatim( 'search', {
		q: query,
		format: 'json',
		limit: '5',
	} );
	return data.map( ( r ) => ( {
		lat: parseFloat( r.lat ),
		lng: parseFloat( r.lon ),
		place: r.name || firstSegment( r.display_name ) || '',
		address: r.display_name,
	} ) );
}
