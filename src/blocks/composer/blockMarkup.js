/**
 * Helpers for writing serialized block markup by hand.
 *
 * The composers build post_content as strings rather than through
 * `@wordpress/blocks` (which is not loaded on the front end). Anything a user or
 * a third-party page supplies must be escaped on the way in, or it can break
 * block validation or close a block comment early.
 */

/**
 * Escape a string for use inside a double-quoted HTML attribute.
 *
 * @param {string} value Raw text.
 * @return {string} Text safe to place between double quotes.
 */
export function escapeAttr( value ) {
	return escapeText( value ).replace( /"/g, '&quot;' );
}

/**
 * Escape plain text for use as HTML element content.
 *
 * @param {string} value Raw text.
 * @return {string} Text with `&`, `<` and `>` escaped.
 */
export function escapeText( value ) {
	return String( value ?? '' )
		.replace( /&/g, '&amp;' )
		.replace( /</g, '&lt;' )
		.replace( />/g, '&gt;' );
}

/**
 * A core/paragraph block holding plain caption text, or '' for a blank
 * caption. Line breaks the user typed are kept as `<br>`.
 *
 * @param {string} caption Raw caption text from a textarea.
 * @return {string} Serialized paragraph block, or an empty string.
 */
export function captionParagraph( caption ) {
	const text = String( caption ?? '' ).trim();
	if ( ! text ) {
		return '';
	}
	const html = escapeText( text ).replace( /\r?\n/g, '<br>' );
	return `<!-- wp:paragraph --><p>${ html }</p><!-- /wp:paragraph -->`;
}

/**
 * Serialize block attributes the way `@wordpress/blocks` serializeAttributes()
 * does: JSON with every sequence that could end the comment or be read as
 * markup replaced by its JSON unicode escape.
 *
 * @param {Object} attrs Block attributes.
 * @return {string} Comment-safe JSON.
 */
export function serializeAttributes( attrs ) {
	return JSON.stringify( attrs )
		.replace( /--/g, '\\u002d\\u002d' )
		.replace( /</g, '\\u003c' )
		.replace( />/g, '\\u003e' )
		.replace( /&/g, '\\u0026' )
		.replace( /\\"/g, '\\u0022' );
}

/**
 * A self-closing block comment for a dynamic block.
 *
 * @param {string} name  Block name, e.g. `better-bookmarks/link-card`.
 * @param {Object} attrs Block attributes.
 * @return {string} Serialized block comment.
 */
export function selfClosingBlock( name, attrs ) {
	return `<!-- wp:${ name } ${ serializeAttributes( attrs ) } /-->`;
}
