/**
 * Unit tests for extension value handling in collect.js.
 *
 * Every companion function call runs guarded, and the request field is built
 * from whatever survives.
 */
import {
	collectExtensionFields,
	initialValueFor,
	resetValues,
	seedValues,
	valueFor,
} from './collect.js';

/**
 * A registry record with the defaults the real registry would fill in.
 *
 * @param {string} name
 * @param {Object} overrides
 * @return {Object} The record.
 */
function ext( name, overrides = {} ) {
	return {
		name,
		priority: 50,
		modes: [ 'status', 'photo', 'video', 'link' ],
		initialValue: () => null,
		isEmpty: ( v ) => v === null || v === undefined || v === '',
		serialize: ( v ) => v,
		persist: false,
		chip: () => null,
		tray: null,
		...overrides,
	};
}

describe( 'collectExtensionFields', () => {
	let error;

	beforeEach( () => {
		error = jest.spyOn( console, 'error' ).mockImplementation( () => {} );
	} );

	afterEach( () => {
		error.mockRestore();
	} );

	it( 'returns {} when nothing is set', () => {
		const extensions = [ ext( 'a' ), ext( 'b' ) ];
		expect(
			collectExtensionFields( extensions, { a: null, b: '' }, 'status' )
		).toEqual( {} );
	} );

	it( 'serializes set values under quickpostr_ext', () => {
		const extensions = [
			ext( 'mood', {
				serialize: ( terms ) => terms.map( ( t ) => t.id ),
			} ),
			ext( 'note' ),
		];
		expect(
			collectExtensionFields(
				extensions,
				{ mood: [ { id: 12 }, { id: 40 } ], note: 'hi' },
				'status'
			)
		).toEqual( { quickpostr_ext: { mood: [ 12, 40 ], note: 'hi' } } );
	} );

	it( 'skips extensions not active in the current mode', () => {
		const extensions = [ ext( 'photo-only', { modes: [ 'photo' ] } ) ];
		const values = { 'photo-only': 'x' };
		expect(
			collectExtensionFields( extensions, values, 'status' )
		).toEqual( {} );
		expect( collectExtensionFields( extensions, values, 'photo' ) ).toEqual(
			{ quickpostr_ext: { 'photo-only': 'x' } }
		);
	} );

	it( 'honours a custom isEmpty', () => {
		const extensions = [
			ext( 'tags', { isEmpty: ( v ) => v.length === 0 } ),
		];
		expect(
			collectExtensionFields( extensions, { tags: [] }, 'status' )
		).toEqual( {} );
	} );

	it( 'falls back to initialValue() for an unseeded extension', () => {
		const extensions = [
			ext( 'late', {
				initialValue: () => 'default',
			} ),
		];
		expect( collectExtensionFields( extensions, {}, 'status' ) ).toEqual( {
			quickpostr_ext: { late: 'default' },
		} );
	} );

	it( 'omits an extension whose serialize throws and keeps the rest', () => {
		const extensions = [
			ext( 'broken', {
				serialize: () => {
					throw new Error( 'boom' );
				},
			} ),
			ext( 'fine' ),
		];
		expect(
			collectExtensionFields(
				extensions,
				{ broken: 'x', fine: 'y' },
				'status'
			)
		).toEqual( { quickpostr_ext: { fine: 'y' } } );
		expect( error ).toHaveBeenCalledTimes( 1 );
	} );

	it( 'treats a throwing isEmpty as empty', () => {
		const extensions = [
			ext( 'broken', {
				isEmpty: () => {
					throw new Error( 'boom' );
				},
			} ),
		];
		expect(
			collectExtensionFields( extensions, { broken: 'x' }, 'status' )
		).toEqual( {} );
	} );

	it( 'omits a serialize result of undefined', () => {
		const extensions = [ ext( 'a', { serialize: () => undefined } ) ];
		expect(
			collectExtensionFields( extensions, { a: 'x' }, 'status' )
		).toEqual( {} );
	} );
} );

describe( 'value helpers', () => {
	let error;

	beforeEach( () => {
		error = jest.spyOn( console, 'error' ).mockImplementation( () => {} );
	} );

	afterEach( () => {
		error.mockRestore();
	} );

	it( 'initialValueFor returns null when initialValue throws', () => {
		expect(
			initialValueFor(
				ext( 'a', {
					initialValue: () => {
						throw new Error( 'boom' );
					},
				} )
			)
		).toBeNull();
		expect( error ).toHaveBeenCalledTimes( 1 );
	} );

	it( 'valueFor prefers a seeded value, even a falsy one', () => {
		const extensions = [ ext( 'a', { initialValue: () => 'init' } ) ];
		expect( valueFor( extensions, { a: 0 }, 'a' ) ).toBe( 0 );
		expect( valueFor( extensions, {}, 'a' ) ).toBe( 'init' );
		expect( valueFor( extensions, {}, 'unknown' ) ).toBeNull();
	} );

	it( 'seedValues only touches missing names and keeps identity otherwise', () => {
		const extensions = [
			ext( 'a', { initialValue: () => 'A' } ),
			ext( 'b', { initialValue: () => 'B' } ),
		];
		const seeded = seedValues( extensions, { a: 'kept' } );
		expect( seeded ).toEqual( { a: 'kept', b: 'B' } );
		expect( seedValues( extensions, seeded ) ).toBe( seeded );
	} );

	it( 'resetValues resets non-persistent values and keeps persistent ones', () => {
		const extensions = [
			ext( 'a', { initialValue: () => 'A' } ),
			ext( 'geo', { initialValue: () => 'none', persist: true } ),
		];
		expect(
			resetValues( extensions, { a: 'typed', geo: 'London', other: 1 } )
		).toEqual( { a: 'A', geo: 'London', other: 1 } );
	} );
} );
