/**
 * Upload a video post's media and build its content.
 */
import {
	uploadMedia,
	requestVideoMuxrUpload,
	uploadToMux,
	pollVideoMuxrStatus,
	buildQuickpostrFields,
} from './api.js';
import { buildMuxVideoContent, buildVideoContent } from './videoContent.js';

/**
 * Get the video to where the post can play it, then return the post fields
 * that point at it.
 *
 * Three paths: a fresh file goes straight to Mux when VideoMuxr is active
 * (`useMux`), a media-library pick is used as is, and any other file is
 * uploaded to the WordPress media library.
 *
 * @param {Object}                                    source
 * @param {File|null}                                 source.file             A freshly picked file.
 * @param {{id: number, source_url: string}|null}     source.libraryMediaItem A media-library pick.
 * @param {string}                                    source.caption          Raw caption text.
 * @param {boolean}                                   source.useMux           Upload `file` to Mux.
 * @param {Object}                                    [callbacks]
 * @param {(phase: 'uploading'|'processing') => void} [callbacks.onPhase]     Mux path progress.
 * @param {(percent: number) => void}                 [callbacks.onProgress]  Mux upload percentage.
 * @return {Promise<Object>} `content`, plus `featured_media` for a WordPress
 *                           attachment or `quickpostr_video` for a Mux asset.
 */
export async function uploadVideo(
	{ file, libraryMediaItem, caption, useMux },
	{ onPhase, onProgress } = {}
) {
	if ( useMux ) {
		onPhase?.( 'uploading' );
		onProgress?.( 0 );

		const { upload_id: uploadId, upload_url: uploadUrl } =
			await requestVideoMuxrUpload();
		await uploadToMux( uploadUrl, file, onProgress );

		onPhase?.( 'processing' );
		const { playbackId, assetId, aspectRatio } =
			await pollVideoMuxrStatus( uploadId );

		return {
			content: buildMuxVideoContent(
				playbackId,
				assetId,
				aspectRatio,
				caption
			),
			...buildQuickpostrFields( { playbackId, assetId } ),
		};
	}

	const media = libraryMediaItem ?? ( await uploadMedia( file ) );

	return {
		content: buildVideoContent( media.id, media.source_url, caption ),
		featured_media: media.id,
	};
}
