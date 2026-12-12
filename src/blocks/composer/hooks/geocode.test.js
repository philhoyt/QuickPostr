/**
 * Unit tests for geocode.js: provider choice and request building.
 */
import {
	NOMINATIM,
	usesNominatim,
	googleProxyConfig,
	reverseGeocode,
	forwardGeocode,
	resetNominatimState,
	NOMINATIM_INTERVAL_MS,
} from './geocode.js';

const PROXY = 'https://example.test/wp-json/geotagr/v1/geocode';

function mockFetch( body ) {
	global.fetch = jest.fn().mockResolvedValue( {
		json: () => Promise.resolve( body ),
	} );
}

function setGeoConfig( geoConfig ) {
	window.quickpostrConfig =
		geoConfig === undefined ? undefined : { geoTagrGeocoding: geoConfig };
}

function requestedUrl() {
	return new URL( global.fetch.mock.calls[ 0 ][ 0 ] );
}

afterEach( () => {
	delete window.quickpostrConfig;
	delete global.fetch;
	resetNominatimState();
	jest.useRealTimers();
} );

describe( 'Nominatim throttle and cache (PRV-07)', () => {
	it( 'spaces search and reverse requests one interval apart', async () => {
		jest.useFakeTimers();
		mockFetch( [] );

		forwardGeocode( 'Cleveland' );
		reverseGeocode( 41.5, -81.7 );
		await jest.advanceTimersByTimeAsync( 0 );
		expect( global.fetch ).toHaveBeenCalledTimes( 1 );

		await jest.advanceTimersByTimeAsync( NOMINATIM_INTERVAL_MS );
		expect( global.fetch ).toHaveBeenCalledTimes( 2 );
	} );

	it( 'answers a repeated search from the cache', async () => {
		mockFetch( [] );

		await forwardGeocode( 'Cleveland' );
		await forwardGeocode( 'Cleveland' );

		expect( global.fetch ).toHaveBeenCalledTimes( 1 );
	} );

	it( 'does not cache a failed lookup', async () => {
		jest.useFakeTimers();
		global.fetch = jest
			.fn()
			.mockRejectedValueOnce( new Error( 'offline' ) )
			.mockResolvedValue( { json: () => Promise.resolve( [] ) } );

		const first = forwardGeocode( 'Akron' );
		const firstSettled = expect( first ).rejects.toThrow( 'offline' );
		await jest.advanceTimersByTimeAsync( 0 );
		await firstSettled;

		const second = forwardGeocode( 'Akron' );
		await jest.advanceTimersByTimeAsync( NOMINATIM_INTERVAL_MS );
		await expect( second ).resolves.toEqual( [] );

		expect( global.fetch ).toHaveBeenCalledTimes( 2 );
	} );
} );

describe( 'usesNominatim / googleProxyConfig', () => {
	it.each( [
		[ 'no config', undefined, true ],
		[ 'nominatim', { provider: 'nominatim' }, true ],
		[ 'mapbox', { provider: 'mapbox', proxyUrl: PROXY }, true ],
		[ 'google without proxy', { provider: 'google' }, true ],
		[ 'google with proxy', { provider: 'google', proxyUrl: PROXY }, false ],
	] )( '%s', ( _, geoConfig, expected ) => {
		setGeoConfig( geoConfig );
		expect( usesNominatim() ).toBe( expected );
		expect( googleProxyConfig() === null ).toBe( expected );
	} );
} );

describe( 'reverseGeocode', () => {
	it( 'calls Nominatim reverse and takes the first display_name segment', async () => {
		mockFetch( { display_name: 'Main St, Springfield, USA' } );
		const result = await reverseGeocode( 1.5, -2.5 );

		const url = requestedUrl();
		expect( url.origin + url.pathname ).toBe( `${ NOMINATIM }/reverse` );
		expect( Object.fromEntries( url.searchParams ) ).toEqual( {
			lat: '1.5',
			lon: '-2.5',
			format: 'json',
		} );
		expect( global.fetch.mock.calls[ 0 ] ).toHaveLength( 1 );
		expect( result ).toEqual( {
			lat: 1.5,
			lng: -2.5,
			place: 'Main St',
			address: 'Main St, Springfield, USA',
		} );
	} );

	it( 'prefers the Nominatim name and tolerates a missing display_name', async () => {
		mockFetch( { name: 'Cafe' } );
		expect( await reverseGeocode( 0, 0 ) ).toEqual( {
			lat: 0,
			lng: 0,
			place: 'Cafe',
			address: '',
		} );
	} );

	it( 'goes through the Google proxy with the nonce', async () => {
		setGeoConfig( { provider: 'google', proxyUrl: PROXY, nonce: 'abc' } );
		mockFetch( { name: 'Park', address: '1 Park Rd' } );
		const result = await reverseGeocode( 3, 4 );

		const url = requestedUrl();
		expect( url.origin + url.pathname ).toBe( PROXY );
		expect( [ ...url.searchParams ] ).toEqual( [
			[ 'type', 'reverse' ],
			[ 'lat', '3' ],
			[ 'lng', '4' ],
		] );
		expect( global.fetch.mock.calls[ 0 ][ 1 ] ).toEqual( {
			headers: { 'X-WP-Nonce': 'abc' },
		} );
		expect( result ).toEqual( {
			lat: 3,
			lng: 4,
			place: 'Park',
			address: '1 Park Rd',
		} );
	} );

	it( 'sends an empty nonce header when none is configured', async () => {
		setGeoConfig( { provider: 'google', proxyUrl: PROXY } );
		mockFetch( null );
		expect( await reverseGeocode( 3, 4 ) ).toEqual( {
			lat: 3,
			lng: 4,
			place: '',
			address: '',
		} );
		expect( global.fetch.mock.calls[ 0 ][ 1 ].headers ).toEqual( {
			'X-WP-Nonce': '',
		} );
	} );
} );

describe( 'forwardGeocode', () => {
	it( 'calls Nominatim search with a limit of five', async () => {
		mockFetch( [
			{ lat: '1.25', lon: '2.5', display_name: 'Town Hall, Somewhere' },
			{ name: 'Pier', lat: '3', lon: '4', display_name: 'Pier, Bay' },
		] );
		const results = await forwardGeocode( 'town hall', { lat: 9, lng: 9 } );

		const url = requestedUrl();
		expect( url.origin + url.pathname ).toBe( `${ NOMINATIM }/search` );
		expect( Object.fromEntries( url.searchParams ) ).toEqual( {
			q: 'town hall',
			format: 'json',
			limit: '5',
		} );
		expect( results ).toEqual( [
			{
				lat: 1.25,
				lng: 2.5,
				place: 'Town Hall',
				address: 'Town Hall, Somewhere',
			},
			{ lat: 3, lng: 4, place: 'Pier', address: 'Pier, Bay' },
		] );
	} );

	it( 'rejects when Nominatim returns a non-array body', async () => {
		mockFetch( { error: 'nope' } );
		await expect( forwardGeocode( 'x' ) ).rejects.toThrow();
	} );

	it( 'passes the bias to the Google proxy', async () => {
		setGeoConfig( { provider: 'google', proxyUrl: PROXY, nonce: 'n' } );
		mockFetch( [ { lat: 1, lng: 2, name: 'A', address: 'A St' } ] );
		const results = await forwardGeocode( 'cafe', { lat: 5, lng: 6 } );

		expect( [ ...requestedUrl().searchParams ] ).toEqual( [
			[ 'type', 'forward' ],
			[ 'query', 'cafe' ],
			[ 'lat', '5' ],
			[ 'lng', '6' ],
		] );
		expect( results ).toEqual( [
			{ lat: 1, lng: 2, place: 'A', address: 'A St' },
		] );
	} );

	it( 'omits the bias when absent and wraps a single proxy result', async () => {
		setGeoConfig( { provider: 'google', proxyUrl: PROXY } );
		mockFetch( { lat: 7, lng: 8 } );
		const results = await forwardGeocode( 'cafe' );

		expect( [ ...requestedUrl().searchParams ] ).toEqual( [
			[ 'type', 'forward' ],
			[ 'query', 'cafe' ],
		] );
		expect( results ).toEqual( [
			{ lat: 7, lng: 8, place: '', address: '' },
		] );
	} );

	it( 'returns no results for an unrecognised proxy body', async () => {
		setGeoConfig( { provider: 'google', proxyUrl: PROXY } );
		mockFetch( { error: 'quota' } );
		expect( await forwardGeocode( 'cafe' ) ).toEqual( [] );
	} );
} );
