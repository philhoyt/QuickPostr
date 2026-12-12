/**
 * Link post content builders.
 */
import { escapeAttr, escapeText, selfClosingBlock } from './blockMarkup.js';

/**
 * Serialize a Better Bookmarks link-card block.
 * Produces a self-closing dynamic block comment that render.php handles. The
 * attributes carry a third-party page's Open Graph text, so they go through
 * the comment-safe serializer.
 *
 * @param {Object} attrs — {url, title, description, image, domain}
 * @return {string} Serialized block comment string.
 */
export function serializeLinkCard( attrs ) {
	return selfClosingBlock( 'better-bookmarks/link-card', attrs );
}

/**
 * Post content for a link: a Better Bookmarks link card when the plugin is
 * active and a preview was fetched, else a paragraph linking the URL.
 *
 * @param {string}      url         Trimmed URL the user entered.
 * @param {Object|null} preview     Open Graph preview, if one was fetched.
 * @param {boolean}     bbAvailable Whether Better Bookmarks is active.
 * @return {string} Serialized block content.
 */
export function buildLinkContent( url, preview, bbAvailable ) {
	if ( bbAvailable && preview ) {
		return serializeLinkCard( preview );
	}

	// A paragraph block, not raw HTML, so the post is block-native like the
	// link-card path.
	const label = escapeText( preview?.title || url );
	return (
		'<!-- wp:paragraph -->\n' +
		`<p><a href="${ escapeAttr( url ) }">${ label }</a></p>\n` +
		'<!-- /wp:paragraph -->'
	);
}
