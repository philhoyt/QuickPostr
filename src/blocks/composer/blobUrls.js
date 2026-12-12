/**
 * Blob URLs that were live and no longer are.
 *
 * @param {string[]} previous URLs rendered before the change.
 * @param {string[]} current  URLs rendered after the change.
 * @return {string[]} The `blob:` URLs in `previous` that `current` dropped.
 */
export function blobUrlsToRevoke( previous, current ) {
	const kept = new Set( current );
	return previous.filter(
		( url ) => url.startsWith( 'blob:' ) && ! kept.has( url )
	);
}
