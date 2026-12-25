import { orderChips } from './chipOrder.js';

const chips = [ 'title', 'date', 'geo', 'rating' ].map( ( key ) => ( {
	key,
} ) );
const keys = ( list ) => list.map( ( chip ) => chip.key );

describe( 'orderChips', () => {
	it( 'keeps the default order when nothing is saved', () => {
		expect( keys( orderChips( chips, [] ) ) ).toEqual( keys( chips ) );
		expect( keys( orderChips( chips, undefined ) ) ).toEqual(
			keys( chips )
		);
	} );

	it( 'applies the saved order', () => {
		expect(
			keys( orderChips( chips, [ 'rating', 'geo', 'date', 'title' ] ) )
		).toEqual( [ 'rating', 'geo', 'date', 'title' ] );
	} );

	it( 'puts chips the saved order does not name at the end', () => {
		expect( keys( orderChips( chips, [ 'geo', 'title' ] ) ) ).toEqual( [
			'geo',
			'title',
			'date',
			'rating',
		] );
	} );

	it( 'ignores saved keys with no chip', () => {
		expect( keys( orderChips( chips, [ 'gone', 'date' ] ) ) ).toEqual( [
			'date',
			'title',
			'geo',
			'rating',
		] );
	} );

	it( 'does not change the array it was given', () => {
		const before = keys( chips );
		orderChips( chips, [ 'rating' ] );
		expect( keys( chips ) ).toEqual( before );
	} );
} );
