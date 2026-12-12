/**
 * Video post content builders.
 */
import {
	captionParagraph,
	escapeAttr,
	selfClosingBlock,
} from './blockMarkup.js';

/**
 * Append the caption paragraph, if any, after a media block.
 *
 * @param {string} block   Serialized media block.
 * @param {string} caption Raw caption text.
 * @return {string} Serialized content.
 */
function withCaption( block, caption ) {
	const paragraph = captionParagraph( caption );
	return paragraph ? `${ block }\n\n${ paragraph }` : block;
}

/**
 * A core/video block for a WordPress media library video.
 *
 * @param {number} mediaId  Attachment ID.
 * @param {string} mediaUrl Attachment source URL.
 * @param {string} caption  Raw caption text.
 * @return {string} Serialized content.
 */
export function buildVideoContent( mediaId, mediaUrl, caption ) {
	const videoBlock = `<!-- wp:video {"id":${ Number( mediaId ) }} --><figure class="wp-block-video"><video controls src="${ escapeAttr(
		mediaUrl
	) }"></video></figure><!-- /wp:video -->`;
	return withCaption( videoBlock, caption );
}

/**
 * A videomuxr/video block for a video uploaded to Mux.
 *
 * @param {string} playbackId  Mux playback ID.
 * @param {string} assetId     Mux asset ID.
 * @param {string} aspectRatio Aspect ratio, e.g. `16:9`.
 * @param {string} caption     Raw caption text.
 * @return {string} Serialized content.
 */
export function buildMuxVideoContent(
	playbackId,
	assetId,
	aspectRatio,
	caption
) {
	return withCaption(
		selfClosingBlock( 'videomuxr/video', {
			playbackId,
			assetId,
			aspectRatio,
		} ),
		caption
	);
}
