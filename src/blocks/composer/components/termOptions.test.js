/**
 * Unit tests for termOptions.js.
 */
import { deriveOptions, stepIndex } from './termOptions.js';

const popular = [
	{ id: 1, name: 'News' },
	{ id: 2, name: 'Notes' },
	{ id: 3, name: 'Photos' },
];

function derive( overrides ) {
	return deriveOptions( {
		input: '',
		popular,
		suggestions: [],
		selected: [],
		names: {},
		searching: false,
		...overrides,
	} );
}

const termIds = ( options ) =>
	options.map( ( option ) =>
		option.type === 'term' ? option.term.id : option.type
	);

describe( 'deriveOptions', () => {
	it( 'lists the popular terms, minus selected ones, for an empty field', () => {
		const result = derive( { selected: [ 2 ] } );
		expect( result.showPopular ).toBe( true );
		expect( result.typed ).toBe( '' );
		expect( result.exactMatch ).toBeNull();
		expect( result.alreadyAdded ).toBe( false );
		expect( termIds( result.options ) ).toEqual( [ 1, 3 ] );
		expect( result.hasRows ).toBe( true );
	} );

	it( 'narrows the popular list below the search threshold', () => {
		const result = derive( { input: ' N ' } );
		expect( result.typed ).toBe( 'N' );
		expect( result.showPopular ).toBe( true );
		expect( termIds( result.options ) ).toEqual( [ 1, 2 ] );
	} );

	it( 'has no rows when nothing popular matches', () => {
		const result = derive( { input: 'z' } );
		expect( result.options ).toEqual( [] );
		expect( result.hasRows ).toBe( false );
	} );

	it( 'offers a create row after a search with no exact match', () => {
		const result = derive( {
			input: 'Trav',
			suggestions: [ { id: 9, name: 'Travel' } ],
		} );
		expect( result.showPopular ).toBe( false );
		expect( result.exactMatch ).toBeUndefined();
		expect( termIds( result.options ) ).toEqual( [ 9, 'create' ] );
	} );

	it( 'withholds the create row while searching but keeps the list open', () => {
		const result = derive( { input: 'Trav', searching: true } );
		expect( result.options ).toEqual( [] );
		expect( result.hasRows ).toBe( true );
	} );

	it( 'finds an exact match case-insensitively and does not offer create', () => {
		const travel = { id: 9, name: 'Travel' };
		const result = derive( { input: 'travel', suggestions: [ travel ] } );
		expect( result.exactMatch ).toBe( travel );
		expect( result.alreadyAdded ).toBe( false );
		expect( termIds( result.options ) ).toEqual( [ 9 ] );
	} );

	it( 'flags an exact match that is already selected', () => {
		const result = derive( {
			input: 'Travel',
			suggestions: [ { id: 9, name: 'Travel' } ],
			selected: [ 9 ],
		} );
		expect( result.alreadyAdded ).toBe( true );
		expect( result.options ).toEqual( [] );
		expect( result.hasRows ).toBe( true );
	} );

	it( 'flags a typed name that matches a selected term not in the results', () => {
		const result = derive( {
			input: 'travel',
			selected: [ 9 ],
			names: { 9: 'Travel' },
		} );
		expect( result.exactMatch ).toBeUndefined();
		expect( result.alreadyAdded ).toBe( true );
		expect( result.options ).toEqual( [] );
	} );
} );

describe( 'stepIndex', () => {
	it.each( [
		[ -1, 1, 3, 0 ],
		[ -1, -1, 3, 2 ],
		[ 0, 1, 3, 1 ],
		[ 2, 1, 3, 0 ],
		[ 0, -1, 3, 2 ],
		[ 1, -1, 3, 0 ],
		[ -5, 1, 3, 0 ],
	] )(
		'from %i by %i of %i gives %i',
		( current, step, length, expected ) => {
			expect( stepIndex( current, step, length ) ).toBe( expected );
		}
	);
} );
