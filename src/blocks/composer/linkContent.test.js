/**
 * Unit tests for the link post content builders.
 */
import { buildLinkContent, serializeLinkCard } from './linkContent.js';

describe( 'buildLinkContent', () => {
	const preview = {
		url: 'https://example.com/a',
		title: 'An <article>',
		description: 'About -- things',
		image: '',
		domain: 'example.com',
	};

	it( 'serializes a link card when Better Bookmarks has a preview', () => {
		expect(
			buildLinkContent( 'https://example.com/a', preview, true )
		).toBe( serializeLinkCard( preview ) );
		expect( serializeLinkCard( preview ) ).toMatch(
			/^<!-- wp:better-bookmarks\/link-card \{.*\} \/-->$/
		);
	} );

	it( 'escapes preview text inside the link card comment', () => {
		const card = serializeLinkCard( preview );
		expect( card ).not.toContain( '<article>' );
		expect( card ).not.toContain( 'About --' );
	} );

	it( 'falls back to a paragraph without Better Bookmarks', () => {
		expect(
			buildLinkContent( 'https://example.com/a', preview, false )
		).toBe(
			'<!-- wp:paragraph -->\n' +
				'<p><a href="https://example.com/a">An &lt;article&gt;</a></p>\n' +
				'<!-- /wp:paragraph -->'
		);
	} );

	it( 'labels the paragraph with the URL when there is no preview', () => {
		expect(
			buildLinkContent( 'https://x.test/?a=1&b="2"', null, true )
		).toBe(
			'<!-- wp:paragraph -->\n' +
				'<p><a href="https://x.test/?a=1&amp;b=&quot;2&quot;">https://x.test/?a=1&amp;b="2"</a></p>\n' +
				'<!-- /wp:paragraph -->'
		);
	} );
} );
