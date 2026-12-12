/**
 * Unit tests for submissionFields(), the REST body every composer sends.
 */
import { submissionFields } from './submissionFields.js';

describe( 'submissionFields', () => {
	const shared = {
		title: '  My title  ',
		status: 'publish',
		tags: [ 1 ],
		categories: [ 2 ],
		extensionFields: {},
		postDate: '',
		updatesExistingPost: false,
	};

	it( 'merges the composer fields with the shared ones', () => {
		expect(
			submissionFields( { content: 'c', format: 'link' }, shared )
		).toEqual( {
			title: 'My title',
			content: 'c',
			format: 'link',
			status: 'publish',
			tags: [ 1 ],
			categories: [ 2 ],
			meta: { _quickpostr_post: '1' },
		} );
	} );

	it( 'leaves the meta flag off when publishing an existing draft', () => {
		const fields = submissionFields(
			{ content: 'c', format: 'status' },
			{ ...shared, updatesExistingPost: true }
		);
		expect( fields ).not.toHaveProperty( 'meta' );
	} );

	it( 'sends a date only when one was picked, with seconds', () => {
		expect( submissionFields( {}, shared ) ).not.toHaveProperty( 'date' );
		expect(
			submissionFields( {}, { ...shared, postDate: '2026-08-20T14:30' } )
				.date
		).toBe( '2026-08-20T14:30:00' );
	} );

	it( 'passes extension fields and media fields through', () => {
		const fields = submissionFields(
			{ content: 'v', format: 'video', featured_media: 5 },
			{ ...shared, extensionFields: { quickpostr_ext: { geo: 'x' } } }
		);
		expect( fields.featured_media ).toBe( 5 );
		expect( fields.quickpostr_ext ).toEqual( { geo: 'x' } );
	} );
} );
