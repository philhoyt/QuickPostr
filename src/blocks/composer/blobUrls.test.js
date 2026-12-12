/**
 * Unit tests for the blob URL revoke selection.
 */
import { blobUrlsToRevoke } from './blobUrls.js';

describe( 'blobUrlsToRevoke', () => {
	it( 'keeps every URL when the list is reordered', () => {
		expect(
			blobUrlsToRevoke( [ 'blob:a', 'blob:b' ], [ 'blob:b', 'blob:a' ] )
		).toEqual( [] );
	} );

	it( 'keeps every URL when only alt text changes', () => {
		const urls = [ 'blob:a', 'blob:b' ];
		expect( blobUrlsToRevoke( urls, [ ...urls ] ) ).toEqual( [] );
	} );

	it( 'revokes the URLs a new pick replaced', () => {
		expect(
			blobUrlsToRevoke( [ 'blob:a', 'blob:b' ], [ 'blob:c' ] )
		).toEqual( [ 'blob:a', 'blob:b' ] );
	} );

	it( 'revokes everything when the photos are cleared', () => {
		expect( blobUrlsToRevoke( [ 'blob:a' ], [] ) ).toEqual( [ 'blob:a' ] );
	} );

	it( 'never revokes a media library URL', () => {
		expect(
			blobUrlsToRevoke( [ 'https://example.test/a.jpg', 'blob:b' ], [] )
		).toEqual( [ 'blob:b' ] );
	} );
} );
