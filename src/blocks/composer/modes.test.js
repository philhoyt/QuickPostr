/**
 * Unit tests for the shared composer mode list.
 */
import { getModes } from './modes.js';
import blockJson from './block.json';

describe( 'getModes', () => {
	it( 'lists the modes in mode-bar order with labels', () => {
		expect( getModes() ).toEqual( [
			{ value: 'status', label: 'Status' },
			{ value: 'photo', label: 'Photo' },
			{ value: 'video', label: 'Video' },
			{ value: 'link', label: 'Link' },
		] );
	} );

	it( 'matches the defaultMode enum in block.json', () => {
		expect( getModes().map( ( m ) => m.value ) ).toEqual(
			blockJson.attributes.defaultMode.enum
		);
	} );
} );
