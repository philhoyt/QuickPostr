/**
 * Single-photo post content helper.
 *
 * A single photo is stored as a core/image block in post_content (matching the
 * per-image markup used by buildGalleryContent), optionally followed by a
 * caption paragraph — instead of a featured image.
 */

import { captionParagraph, escapeAttr } from './blockMarkup.js';

export { escapeAttr };

/**
 * Resolve the alt text for a published image: the user's alt text when given,
 * else the caption, else an empty string (decorative).
 *
 * @param {string} alt     Alt text the user typed for this image.
 * @param {string} caption The post caption, shared by every image in the post.
 * @return {string} Unescaped alt text.
 */
export function resolveAlt( alt, caption ) {
	const trimmedAlt = ( alt ?? '' ).trim();
	if ( trimmedAlt ) {
		return trimmedAlt;
	}
	return ( caption ?? '' ).trim();
}

/**
 * Build serialized content for a single-photo post: a core/image block plus an
 * optional caption paragraph.
 *
 * @param {number} mediaId  Attachment ID.
 * @param {string} mediaUrl Attachment source URL.
 * @param {string} caption  Optional caption text.
 * @param {string} alt      Optional alt text; falls back to the caption.
 * @return {string} Serialized block content.
 */
export function buildSinglePhotoContent(
	mediaId,
	mediaUrl,
	caption,
	alt = ''
) {
	return withCaption(
		imageBlock( { id: mediaId, source_url: mediaUrl, alt }, caption ),
		caption
	);
}

/**
 * Upload a photo post's images if they are fresh files, then build its
 * content: a single image block for one photo, a gallery for two or more.
 *
 * Photos are all files or all library picks: every way of adding photos
 * replaces the whole set, so the first photo says which.
 *
 * @param {Array<{file: File|null, mediaId: number|null, sourceUrl: string|null, alt: string}>} photos  At least one photo.
 * @param {string}                                                                              caption Raw caption text.
 * @param {(file: File, alt: string) => Promise<{id: number, source_url: string}>}              upload  Uploads one file, e.g. uploadMedia().
 * @return {Promise<{format: string, content: string}>} Post format and content.
 */
export async function buildPhotoPost( photos, caption, upload ) {
	const isFromFiles = photos[ 0 ].file !== null;
	const mediaItems = isFromFiles
		? (
				await Promise.all(
					photos.map( ( p ) =>
						upload( p.file, resolveAlt( p.alt, caption ) )
					)
				)
			).map( ( m, i ) => ( {
				id: m.id,
				source_url: m.source_url,
				alt: photos[ i ].alt,
			} ) )
		: photos.map( ( p ) => ( {
				id: p.mediaId,
				source_url: p.sourceUrl,
				alt: p.alt,
			} ) );

	if ( mediaItems.length >= 2 ) {
		return {
			format: 'gallery',
			content: buildGalleryContent( mediaItems, caption ),
		};
	}

	const [ media ] = mediaItems;
	return {
		format: 'image',
		content: buildSinglePhotoContent(
			media.id,
			media.source_url,
			caption,
			media.alt
		),
	};
}

/**
 * Build serialized gallery block content as a core/gallery block with the
 * QuickPostr Slider block style. The output matches core/gallery save() for
 * WP 6.7+ (nested-images format) so the block editor validates cleanly.
 *
 * @param {Array<{id: number, source_url: string, alt?: string}>} mediaItems Uploaded images.
 * @param {string}                                                caption    Raw caption text.
 * @return {string} Serialized gallery block markup.
 */
export function buildGalleryContent( mediaItems, caption ) {
	const innerBlocks = mediaItems
		.map( ( m ) => imageBlock( m, caption ) )
		.join( '\n' );

	const gallery =
		`<!-- wp:gallery {"linkTo":"none","imageCrop":false,"className":"is-style-quickpostr-slider"} -->\n` +
		`<figure class="wp-block-gallery has-nested-images columns-default is-style-quickpostr-slider">` +
		innerBlocks +
		`</figure>\n` +
		`<!-- /wp:gallery -->`;

	return withCaption( gallery, caption );
}

/**
 * One core/image block.
 *
 * @param {{id: number, source_url: string, alt?: string}} media   Uploaded image.
 * @param {string}                                         caption Post caption, the alt fallback.
 * @return {string} Serialized image block.
 */
function imageBlock( media, caption ) {
	const id = Number( media.id );
	return (
		`<!-- wp:image {"id":${ id },"sizeSlug":"large","linkDestination":"none"} -->\n` +
		`<figure class="wp-block-image size-large"><img src="${ escapeAttr(
			media.source_url
		) }" alt="${ escapeAttr(
			resolveAlt( media.alt, caption )
		) }" class="wp-image-${ id }"/></figure>\n` +
		`<!-- /wp:image -->`
	);
}

/**
 * Append the caption paragraph, if any, after a media block.
 *
 * @param {string} block   Serialized block.
 * @param {string} caption Raw caption text.
 * @return {string} Serialized content.
 */
function withCaption( block, caption ) {
	const paragraph = captionParagraph( caption );
	return paragraph ? `${ block }\n${ paragraph }` : block;
}
