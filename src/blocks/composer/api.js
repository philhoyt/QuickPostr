/**
 * WordPress REST API wrapper.
 *
 * All requests are authenticated via the WP nonce injected by render.php.
 * No Application Passwords — the user is already logged in.
 */

import { __, sprintf } from '@wordpress/i18n';

const config = window.quickpostrConfig ?? {};

/**
 * Absolute URL for a REST route.
 *
 * @param {string} path — relative to restUrl, e.g. '/wp/v2/posts'
 * @return {string} Absolute URL.
 */
function restUrl( path ) {
	return ( config.restUrl ?? '' ).replace( /\/$/, '' ) + path;
}

/**
 * Throw for a non-2xx response, using the REST error message when the body
 * carries one and a status-code message otherwise.
 *
 * @param {Response} res
 * @return {Promise<void>} Resolves when the response is ok.
 */
async function assertOk( res ) {
	if ( res.ok ) {
		return;
	}
	let message = sprintf(
		/* translators: %d: HTTP status code. */
		__( 'Request failed (HTTP %d).', 'quickpostr' ),
		res.status
	);
	try {
		const data = await res.json();
		message = data.message ?? message;
	} catch ( _ ) {}
	throw new Error( message );
}

/**
 * @param {string}      method
 * @param {string}      path   — relative to restUrl, e.g. '/wp/v2/posts'
 * @param {object|null} body
 * @return {Promise<unknown>} Parsed JSON response.
 */
async function request( method, path, body = null ) {
	const headers = {
		'X-WP-Nonce': config.nonce ?? '',
	};

	const init = { method, headers, credentials: 'include' };

	if ( body !== null ) {
		headers[ 'Content-Type' ] = 'application/json';
		init.body = JSON.stringify( body );
	}

	const res = await fetch( restUrl( path ), init );
	await assertOk( res );
	return res.json();
}

/**
 * Create a new post.
 *
 * @param {Object} fields — post fields matching the WP REST posts schema.
 * @return {Promise<object>} The created post object.
 */
export function createPost( fields ) {
	return request( 'POST', '/wp/v2/posts', fields );
}

/**
 * Build the quickpostr_video write-only post field.
 *
 * Registered on the core post resource by QuickPostr_Rest::register_post_fields(),
 * it writes the protected _videomuxr_* meta that the core `meta` param cannot
 * reach. Spread the result into the fields passed to createPost(): the key is
 * omitted entirely when there is no Mux upload, so an ordinary video post
 * sends nothing extra. Location travels in quickpostr_ext.geo instead; see
 * extensions/geo.js.
 *
 * @param {Object|null} video — { playbackId, assetId } when VideoMuxr handled the upload.
 * @return {Object} Zero or one namespaced field key.
 */
export function buildQuickpostrFields( video = null ) {
	const fields = {};

	if ( video?.playbackId ) {
		fields.quickpostr_video = {
			playback_id: video.playbackId,
			asset_id: video.assetId,
		};
	}

	return fields;
}

/**
 * Upload a media file.
 *
 * @param {File}   file
 * @param {string} alt  Optional alt text to store on the attachment.
 * @return {Promise<object>} The created media object (includes source_url).
 */
export async function uploadMedia( file, alt = '' ) {
	const res = await fetch( restUrl( '/wp/v2/media' ), {
		method: 'POST',
		headers: {
			'X-WP-Nonce': config.nonce ?? '',
			'Content-Disposition': `attachment; filename="${ encodeURIComponent(
				file.name
			) }"`,
			'Content-Type': file.type,
		},
		credentials: 'include',
		body: file,
	} );
	await assertOk( res );

	const media = await res.json();

	// The raw-body upload cannot carry fields, so the alt text is a follow-up
	// write. The post content already carries the alt, so a failure here is
	// not worth blocking the publish over.
	const trimmedAlt = alt.trim();
	if ( trimmedAlt && media?.id ) {
		try {
			const updated = await request(
				'POST',
				`/wp/v2/media/${ media.id }`,
				{
					alt_text: trimmedAlt,
				}
			);
			return { ...media, ...updated };
		} catch ( _ ) {}
	}

	return media;
}

/**
 * Request a Mux direct-upload URL from VideoMuxr.
 *
 * @return {Promise<{upload_id: string, upload_url: string}>} The Mux upload target.
 */
export function requestVideoMuxrUpload() {
	return request( 'POST', '/videomuxr/v1/direct-upload' );
}

/**
 * Upload a file directly to a Mux direct-upload URL via XHR PUT.
 *
 * The upload URL is a pre-signed storage endpoint — it takes the raw file body
 * and needs no WordPress auth header (auth was established when the URL was
 * created). XHR is used instead of fetch() for upload progress events.
 *
 * @param {string}                    uploadUrl  The Mux direct-upload URL.
 * @param {File}                      file       The video file.
 * @param {(percent: number) => void} onProgress Called with an integer percentage (0–100).
 * @return {Promise<void>} Resolves when the upload completes.
 */
export function uploadToMux( uploadUrl, file, onProgress ) {
	return new Promise( ( resolve, reject ) => {
		const xhr = new XMLHttpRequest();
		xhr.open( 'PUT', uploadUrl, true );
		xhr.setRequestHeader(
			'Content-Type',
			file.type || 'application/octet-stream'
		);

		xhr.upload.addEventListener( 'progress', ( e ) => {
			if ( e.lengthComputable && typeof onProgress === 'function' ) {
				onProgress( Math.round( ( e.loaded / e.total ) * 100 ) );
			}
		} );

		xhr.addEventListener( 'load', () => {
			if ( xhr.status >= 200 && xhr.status < 300 ) {
				resolve();
			} else {
				reject(
					new Error(
						sprintf(
							/* translators: %d: HTTP status code. */
							__( 'Upload failed (HTTP %d).', 'quickpostr' ),
							xhr.status
						)
					)
				);
			}
		} );

		xhr.addEventListener( 'error', () =>
			reject(
				new Error(
					__( 'Upload failed — network error.', 'quickpostr' )
				)
			)
		);
		xhr.addEventListener( 'abort', () =>
			reject( new Error( __( 'Upload cancelled.', 'quickpostr' ) ) )
		);

		xhr.send( file );
	} );
}

/**
 * Poll VideoMuxr for the upload status until Mux finishes transcoding.
 *
 * Polls every 3 seconds, up to 60 attempts (~3 minutes), matching the
 * video-comments timeout. Resolves once the asset is ready.
 *
 * @param {string} uploadId The Mux upload ID returned by requestVideoMuxrUpload.
 * @return {Promise<{playbackId: string, assetId: string, aspectRatio: string}>} Ready asset details.
 */
export function pollVideoMuxrStatus( uploadId ) {
	const MAX_ATTEMPTS = 60;
	const INTERVAL_MS = 3000;

	return new Promise( ( resolve, reject ) => {
		let attempts = 0;

		const tick = async () => {
			attempts++;
			try {
				const qs = new URLSearchParams( { upload_id: uploadId } );
				const data = await request(
					'GET',
					`/videomuxr/v1/upload-status?${ qs }`
				);

				if ( data.status === 'errored' ) {
					reject(
						new Error(
							__(
								'Mux could not process this video.',
								'quickpostr'
							)
						)
					);
					return;
				}

				if ( data.status === 'ready' && data.playback_id ) {
					resolve( {
						playbackId: data.playback_id,
						assetId: data.asset_id ?? '',
						aspectRatio: data.aspect_ratio ?? '',
					} );
					return;
				}
			} catch ( err ) {
				reject( err );
				return;
			}

			if ( attempts >= MAX_ATTEMPTS ) {
				reject(
					new Error(
						__(
							'Timed out waiting for the video to process.',
							'quickpostr'
						)
					)
				);
				return;
			}

			setTimeout( tick, INTERVAL_MS );
		};

		tick();
	} );
}

/**
 * Fetch the most-used tags, ordered by post count descending.
 *
 * @return {Promise<Array>} Popular tags.
 */
export function getPopularTags() {
	const qs = new URLSearchParams( {
		orderby: 'count',
		order: 'desc',
		per_page: '8',
		_fields: 'id,name',
	} );
	return request( 'GET', `/wp/v2/tags?${ qs }` );
}

/**
 * Fetch the most-used categories, ordered by post count descending.
 *
 * @return {Promise<Array>} Popular categories.
 */
export function getPopularCategories() {
	const qs = new URLSearchParams( {
		orderby: 'count',
		order: 'desc',
		per_page: '8',
		_fields: 'id,name',
	} );
	return request( 'GET', `/wp/v2/categories?${ qs }` );
}

/**
 * Search tags by name.
 *
 * @param {string} search
 * @return {Promise<Array>} Matching tags.
 */
export function searchTags( search ) {
	const qs = new URLSearchParams( {
		search,
		per_page: '10',
		_fields: 'id,name',
	} );
	return request( 'GET', `/wp/v2/tags?${ qs }` );
}

/**
 * Create a new tag.
 *
 * @param {string} name
 * @return {Promise<{id: number, name: string}>} Created tag.
 */
export function createTag( name ) {
	return request( 'POST', '/wp/v2/tags', { name } );
}

/**
 * Search categories by name.
 *
 *
 * @param {string} search
 * @return {Promise<Array>} Matching categories.
 */
export function searchCategories( search ) {
	const qs = new URLSearchParams( {
		search,
		per_page: '10',
		_fields: 'id,name',
	} );
	return request( 'GET', `/wp/v2/categories?${ qs }` );
}

/**
 * Create a new category.
 *
 * @param {string} name
 * @return {Promise<{id: number, name: string}>} Created category.
 */
export function createCategory( name ) {
	return request( 'POST', '/wp/v2/categories', { name } );
}

/**
 * Fetch a single category by ID.
 *
 * @param {number} id
 * @return {Promise<{id: number, name: string}>} Category object.
 */
export function getCategory( id ) {
	return request( 'GET', `/wp/v2/categories/${ id }?_fields=id,name` );
}

/**
 * Fetch a single tag by ID.
 *
 * @param {number} id
 * @return {Promise<{id: number, name: string}>} Tag object.
 */
export function getTag( id ) {
	return request( 'GET', `/wp/v2/tags/${ id }?_fields=id,name` );
}

/**
 * Update an existing post.
 *
 * @param {number} id
 * @param {Object} fields
 * @return {Promise<object>} Updated post object.
 */
export function updatePost( id, fields ) {
	return request( 'PUT', `/wp/v2/posts/${ id }`, fields );
}

/**
 * Return the current user's latest QuickPostr draft, or null if none.
 *
 * @return {Promise<object|null>} Draft post or null.
 */
export function getDraft() {
	return request( 'GET', '/quickpostr/v1/draft' );
}

/**
 * Move a draft post to the trash.
 *
 * @param {number} id
 * @return {Promise<object>} Trashed post object.
 */
export function discardDraft( id ) {
	return request( 'DELETE', `/wp/v2/posts/${ id }` );
}

/**
 * Fetch a single media attachment by ID.
 *
 * Used to hydrate the photo composer from a PWA-shared image (?qp_share=ID).
 *
 * @param {number} id Attachment ID.
 * @return {Promise<object>} The media object (includes source_url, media_details).
 */
export function getMedia( id ) {
	return request(
		'GET',
		`/wp/v2/media/${ id }?_fields=id,source_url,media_details`
	);
}

/**
 * Fetch Open Graph preview data via the Better Bookmarks REST endpoint.
 * Requires Better Bookmarks to be installed and active.
 *
 * @param {string} url
 * @return {Promise<{url, title, description, image, domain}>} Open Graph preview data.
 */
export function fetchLinkPreview( url ) {
	const qs = new URLSearchParams( { url } );
	return request( 'GET', `/better-bookmarks/v1/preview?${ qs }` );
}
