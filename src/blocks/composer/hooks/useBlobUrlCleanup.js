import { useEffect, useRef } from '@wordpress/element';
import { blobUrlsToRevoke } from '../blobUrls.js';

function revokeAll( urls ) {
	urls.forEach( ( url ) => URL.revokeObjectURL( url ) );
}

/**
 * Revoke each blob URL once nothing renders it any more.
 *
 * Revoking every URL whenever the list changes would kill previews that are
 * still on screen: editing alt text or reordering photos builds a new list
 * holding the same URLs. This revokes only the URLs a change removed, and the
 * rest on unmount.
 *
 * @param {string[]} urls The preview URLs currently rendered.
 */
export default function useBlobUrlCleanup( urls ) {
	const liveRef = useRef( [] );

	useEffect( () => {
		revokeAll( blobUrlsToRevoke( liveRef.current, urls ) );
		liveRef.current = urls;
	}, [ urls ] );

	useEffect( () => {
		const live = liveRef;
		return () => revokeAll( blobUrlsToRevoke( live.current, [] ) );
	}, [] );
}
