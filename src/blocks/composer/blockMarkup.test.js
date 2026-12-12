/**
 * Escaping for hand-built block markup (BLK-05, BLK-06 in the 2026-12-11 audit).
 */
import {
	captionParagraph,
	escapeAttr,
	escapeText,
	selfClosingBlock,
	serializeAttributes,
} from './blockMarkup.js';
import {
	buildGalleryContent,
	buildSinglePhotoContent,
} from './photoContent.js';
import { buildMuxVideoContent, buildVideoContent } from './videoContent.js';

/** Block delimiters as core's default parser tokenizes them. */
const DELIMITER = /<!--\s+\/?wp:[a-z][a-z0-9_/-]*[\s\S]*?\/?-->/g;

const HOSTILE = 'Tom & Jerry <b>x</b> <!-- /wp:paragraph --><!-- wp:html -->';

describe( 'escapeText', () => {
	it( 'escapes &, < and >', () => {
		expect( escapeText( 'a & <b> c' ) ).toBe( 'a &amp; &lt;b&gt; c' );
	} );

	it( 'leaves quotes alone', () => {
		expect( escapeText( '"q"' ) ).toBe( '"q"' );
	} );

	it( 'treats null as empty', () => {
		expect( escapeText( null ) ).toBe( '' );
	} );
} );

describe( 'escapeAttr', () => {
	it( 'also escapes double quotes', () => {
		expect( escapeAttr( '"<&>' ) ).toBe( '&quot;&lt;&amp;&gt;' );
	} );
} );

describe( 'captionParagraph', () => {
	it( 'is empty for a blank caption', () => {
		expect( captionParagraph( '   ' ) ).toBe( '' );
	} );

	it( 'escapes markup and block delimiters in the caption', () => {
		const html = captionParagraph( HOSTILE );
		expect( html.match( DELIMITER ) ).toEqual( [
			'<!-- wp:paragraph -->',
			'<!-- /wp:paragraph -->',
		] );
		expect( html ).toContain( 'Tom &amp; Jerry &lt;b&gt;x&lt;/b&gt;' );
	} );

	it( 'keeps line breaks as <br>', () => {
		expect( captionParagraph( 'one\ntwo\r\nthree' ) ).toBe(
			'<!-- wp:paragraph --><p>one<br>two<br>three</p><!-- /wp:paragraph -->'
		);
	} );
} );

describe( 'serializeAttributes', () => {
	const attrs = {
		title: 'Breaking --> news <script>&"',
		description: 'a -- b',
	};

	it( 'never contains a comment terminator or markup characters', () => {
		const json = serializeAttributes( attrs );
		expect( json ).not.toMatch( /--|<|>|&/ );
	} );

	it( 'round-trips through JSON.parse', () => {
		expect( JSON.parse( serializeAttributes( attrs ) ) ).toEqual( attrs );
	} );

	it( 'matches the escapes core uses', () => {
		expect( serializeAttributes( { t: '<-->&"' } ) ).toBe(
			'{"t":"\\u003c\\u002d\\u002d\\u003e\\u0026\\u0022"}'
		);
	} );
} );

describe( 'selfClosingBlock', () => {
	it( 'produces exactly one delimiter for a hostile Open Graph title', () => {
		const block = selfClosingBlock( 'better-bookmarks/link-card', {
			url: 'https://example.com',
			title: 'x --> <!-- wp:html --><script>alert(1)</script>',
		} );
		expect( block.match( DELIMITER ) ).toEqual( [ block ] );
		expect( block.endsWith( ' /-->' ) ).toBe( true );
	} );
} );

describe( 'content builders escape the caption', () => {
	it.each( [
		[ 'single photo', () => buildSinglePhotoContent( 1, 'u', HOSTILE ) ],
		[
			'gallery',
			() =>
				buildGalleryContent(
					[
						{ id: 1, source_url: 'a' },
						{ id: 2, source_url: 'b' },
					],
					HOSTILE
				),
		],
		[ 'video', () => buildVideoContent( 1, 'u', HOSTILE ) ],
		[
			'mux video',
			() => buildMuxVideoContent( 'p', 'a', '16:9', HOSTILE ),
		],
	] )( '%s', ( _label, build ) => {
		const content = build();
		expect( content ).not.toContain( '<b>' );
		const delimiters = content.match( DELIMITER ).join( ' ' );
		expect( delimiters ).not.toContain( 'wp:html' );
		expect( content ).toContain( 'Tom &amp; Jerry' );
	} );

	it( 'escapes the image URL and alt text', () => {
		const content = buildSinglePhotoContent( 1, 'u"x', '', 'a"b' );
		expect( content ).toContain( 'src="u&quot;x"' );
		expect( content ).toContain( 'alt="a&quot;b"' );
	} );

	it( 'serializes Mux IDs comment-safely', () => {
		const content = buildMuxVideoContent( 'p-->', 'a', '16:9', '' );
		expect( content.match( DELIMITER ) ).toEqual( [ content ] );
	} );
} );
