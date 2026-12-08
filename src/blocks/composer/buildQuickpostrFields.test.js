/**
 * Unit tests for buildQuickpostrFields() in api.js.
 *
 * This field is the only way the composer writes VideoMuxr post meta now that
 * every composer posts to /wp/v2/posts. The important property is that the
 * key is omitted *entirely* when there is no data for it: an empty object
 * would still invoke the server-side update callback. Location moved to the
 * geo extension; see extensions/geo.test.js.
 *
 * api.js binds `window.quickpostrConfig` at module load, so the module is
 * re-required after the config is set up.
 */
describe( 'buildQuickpostrFields', () => {
	let buildQuickpostrFields;

	beforeEach( () => {
		window.quickpostrConfig = {
			restUrl: 'https://example.com/wp-json/',
			nonce: 'test-nonce',
		};
		jest.resetModules();
		( { buildQuickpostrFields } = require( './api.js' ) );
	} );

	it( 'returns an empty object when there is no video', () => {
		expect( buildQuickpostrFields() ).toEqual( {} );
		expect( buildQuickpostrFields( null ) ).toEqual( {} );
	} );

	it( 'maps Mux ids onto quickpostr_video', () => {
		expect(
			buildQuickpostrFields( {
				playbackId: 'pb_123',
				assetId: 'as_456',
			} )
		).toEqual( {
			quickpostr_video: { playback_id: 'pb_123', asset_id: 'as_456' },
		} );
	} );

	it( 'omits quickpostr_video for a video without a playback id', () => {
		expect( buildQuickpostrFields( { assetId: 'as_456' } ) ).toEqual( {} );
	} );
} );
