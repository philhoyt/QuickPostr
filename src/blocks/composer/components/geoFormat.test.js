/**
 * Unit tests for geoFormat.js.
 */
import { geoErrorMessage, resultLabel } from './geoFormat.js';

describe( 'geoErrorMessage', () => {
	it.each( [
		[
			{ code: 1 },
			'Location permission denied. Search for a place instead.',
		],
		[ { code: 2 }, 'Location unavailable. Search for a place instead.' ],
		[
			{ code: 3 },
			'Location request timed out. Search for a place instead.',
		],
		[
			new Error( 'geolocation-unavailable' ),
			'Geolocation is not supported by your browser. Search for a place instead.',
		],
		[
			new Error( 'network' ),
			'Could not detect your location. Search for a place instead.',
		],
		[
			undefined,
			'Could not detect your location. Search for a place instead.',
		],
	] )( 'maps %p', ( err, expected ) => {
		expect( geoErrorMessage( err ) ).toBe( expected );
	} );

	it( 'lets a position error code win over the message', () => {
		expect(
			geoErrorMessage( { code: 3, message: 'geolocation-unavailable' } )
		).toBe( 'Location request timed out. Search for a place instead.' );
	} );
} );

describe( 'resultLabel', () => {
	it( 'joins the place and the first two address parts', () => {
		expect(
			resultLabel( {
				place: 'Cafe',
				address: '1 Main St, Springfield, IL, USA',
			} )
		).toBe( 'Cafe — 1 Main St, Springfield' );
	} );

	it( 'drops the place when it repeats the short address', () => {
		expect(
			resultLabel( { place: 'Springfield', address: 'Springfield' } )
		).toBe( 'Springfield' );
	} );

	it( 'uses the short address when there is no place', () => {
		expect( resultLabel( { place: '', address: 'A, B, C' } ) ).toBe(
			'A, B'
		);
	} );
} );
