/**
 * Unit tests for the single-photo content build/parse helpers.
 */
import {
	buildGalleryContent,
	buildPhotoPost,
	buildSinglePhotoContent,
	escapeAttr,
	resolveAlt,
} from './photoContent.js';

describe( 'buildSinglePhotoContent', () => {
	it( 'builds a core/image block with the attachment id and url', () => {
		const content = buildSinglePhotoContent( 42, 'https://x/img.jpg', '' );
		expect( content ).toContain( '<!-- wp:image {"id":42,' );
		expect( content ).toContain( 'src="https://x/img.jpg"' );
		expect( content ).toContain( 'class="wp-image-42"' );
		expect( content ).toContain( '<!-- /wp:image -->' );
	} );

	it( 'omits a caption paragraph when the caption is empty', () => {
		expect( buildSinglePhotoContent( 1, 'u', '' ) ).not.toContain(
			'wp:paragraph'
		);
		expect( buildSinglePhotoContent( 1, 'u', '   ' ) ).not.toContain(
			'wp:paragraph'
		);
	} );

	it( 'appends a caption paragraph when a caption is provided', () => {
		const content = buildSinglePhotoContent( 1, 'u', 'A nice sunset' );
		expect( content ).toContain(
			'<!-- wp:paragraph --><p>A nice sunset</p><!-- /wp:paragraph -->'
		);
	} );

	it( 'writes an empty alt when neither alt nor caption is given', () => {
		expect( buildSinglePhotoContent( 1, 'u', '' ) ).toContain( 'alt=""' );
	} );

	it( 'uses the alt text when provided', () => {
		const content = buildSinglePhotoContent( 1, 'u', 'Caption', 'A dog' );
		expect( content ).toContain( 'alt="A dog"' );
	} );

	it( 'falls back to the caption when the alt is empty', () => {
		const content = buildSinglePhotoContent( 1, 'u', 'A nice sunset', '' );
		expect( content ).toContain( 'alt="A nice sunset"' );
	} );

	it( 'escapes the alt text for the attribute', () => {
		const content = buildSinglePhotoContent(
			1,
			'u',
			'',
			'Tom & "Jerry" <3'
		);
		expect( content ).toContain(
			'alt="Tom &amp; &quot;Jerry&quot; &lt;3"'
		);
	} );
} );

describe( 'escapeAttr', () => {
	it( 'replaces & < > and double quotes with entities', () => {
		expect( escapeAttr( '& < > "' ) ).toBe( '&amp; &lt; &gt; &quot;' );
	} );

	it( 'treats null and undefined as empty', () => {
		expect( escapeAttr( null ) ).toBe( '' );
		expect( escapeAttr( undefined ) ).toBe( '' );
	} );
} );

describe( 'resolveAlt', () => {
	it( 'prefers a non-empty alt', () => {
		expect( resolveAlt( 'alt', 'caption' ) ).toBe( 'alt' );
	} );

	it( 'falls back to the caption when the alt is blank', () => {
		expect( resolveAlt( '   ', 'caption' ) ).toBe( 'caption' );
		expect( resolveAlt( undefined, 'caption' ) ).toBe( 'caption' );
	} );

	it( 'returns an empty string when both are blank', () => {
		expect( resolveAlt( '', '  ' ) ).toBe( '' );
	} );
} );

describe( 'buildPhotoPost', () => {
	const file = ( name ) => ( { name, type: 'image/jpeg' } );
	const fakeUpload = () => {
		let next = 100;
		return jest.fn( async ( f ) => {
			next += 1;
			return { id: next, source_url: `https://x/${ f.name }` };
		} );
	};

	it( 'uploads a single file with its resolved alt and builds an image post', async () => {
		const upload = fakeUpload();
		const post = await buildPhotoPost(
			[
				{
					file: file( 'a.jpg' ),
					mediaId: null,
					sourceUrl: null,
					alt: '',
				},
			],
			'Sunset',
			upload
		);

		expect( upload ).toHaveBeenCalledTimes( 1 );
		expect( upload ).toHaveBeenCalledWith( file( 'a.jpg' ), 'Sunset' );
		expect( post ).toEqual( {
			format: 'image',
			content: buildSinglePhotoContent(
				101,
				'https://x/a.jpg',
				'Sunset',
				''
			),
		} );
	} );

	it( 'uses a library pick without uploading', async () => {
		const upload = fakeUpload();
		const post = await buildPhotoPost(
			[
				{
					file: null,
					mediaId: 9,
					sourceUrl: 'https://x/lib.jpg',
					alt: 'A',
				},
			],
			'',
			upload
		);

		expect( upload ).not.toHaveBeenCalled();
		expect( post ).toEqual( {
			format: 'image',
			content: buildSinglePhotoContent( 9, 'https://x/lib.jpg', '', 'A' ),
		} );
	} );

	it( 'uploads every file and builds a gallery in photo order', async () => {
		const upload = fakeUpload();
		const post = await buildPhotoPost(
			[
				{
					file: file( 'a.jpg' ),
					mediaId: null,
					sourceUrl: null,
					alt: 'First',
				},
				{
					file: file( 'b.jpg' ),
					mediaId: null,
					sourceUrl: null,
					alt: '',
				},
			],
			'Cap',
			upload
		);

		expect( upload.mock.calls ).toEqual( [
			[ file( 'a.jpg' ), 'First' ],
			[ file( 'b.jpg' ), 'Cap' ],
		] );
		expect( post ).toEqual( {
			format: 'gallery',
			content: buildGalleryContent(
				[
					{ id: 101, source_url: 'https://x/a.jpg', alt: 'First' },
					{ id: 102, source_url: 'https://x/b.jpg', alt: '' },
				],
				'Cap'
			),
		} );
	} );

	it( 'builds a gallery from library picks without uploading', async () => {
		const upload = fakeUpload();
		const post = await buildPhotoPost(
			[
				{
					file: null,
					mediaId: 1,
					sourceUrl: 'https://x/1.jpg',
					alt: '',
				},
				{
					file: null,
					mediaId: 2,
					sourceUrl: 'https://x/2.jpg',
					alt: 'Two',
				},
			],
			'',
			upload
		);

		expect( upload ).not.toHaveBeenCalled();
		expect( post.format ).toBe( 'gallery' );
		expect( post.content ).toBe(
			buildGalleryContent(
				[
					{ id: 1, source_url: 'https://x/1.jpg', alt: '' },
					{ id: 2, source_url: 'https://x/2.jpg', alt: 'Two' },
				],
				''
			)
		);
	} );
} );
