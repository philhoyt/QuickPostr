import { __ } from '@wordpress/i18n';

/**
 * GeolocationPositionError codes.
 *
 * @see https://developer.mozilla.org/docs/Web/API/GeolocationPositionError/code
 */
const PERMISSION_DENIED = 1;
const POSITION_UNAVAILABLE = 2;
const TIMEOUT = 3;

/**
 * User-facing message for a failed location detect.
 *
 * @param {GeolocationPositionError|Error|undefined} err What detect() threw.
 * @return {string} Translated message pointing the user at search instead.
 */
export function geoErrorMessage( err ) {
	switch ( err?.code ) {
		case PERMISSION_DENIED:
			return __(
				'Location permission denied. Search for a place instead.',
				'quickpostr'
			);
		case POSITION_UNAVAILABLE:
			return __(
				'Location unavailable. Search for a place instead.',
				'quickpostr'
			);
		case TIMEOUT:
			return __(
				'Location request timed out. Search for a place instead.',
				'quickpostr'
			);
	}
	if ( err?.message === 'geolocation-unavailable' ) {
		return __(
			'Geolocation is not supported by your browser. Search for a place instead.',
			'quickpostr'
		);
	}
	return __(
		'Could not detect your location. Search for a place instead.',
		'quickpostr'
	);
}

/**
 * Button text for one search result: place name plus the first two address
 * parts, or just the address parts when the place name repeats them.
 *
 * @param {{place: string, address: string}} result A geocoding result.
 * @return {string} The option label.
 */
export function resultLabel( result ) {
	const shortAddress = result.address
		.split( ',' )
		.slice( 0, 2 )
		.join( ',' )
		.trim();
	return result.place && result.place !== shortAddress
		? `${ result.place } — ${ shortAddress }`
		: shortAddress;
}
