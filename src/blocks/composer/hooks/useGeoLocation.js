import { useState } from '@wordpress/element';
import { reverseGeocode } from './geocode.js';

/**
 * Hook wrapping the browser Geolocation API + provider-aware reverse geocode.
 *
 * The provider choice and requests live in geocode.js; this hook only owns
 * the browser position request and the loading flag.
 *
 * Returns { detect, loading } where detect() is an async function that:
 *  - Requests the user's current position
 *  - Reverse-geocodes it via the configured provider
 *  - Returns { lat, lng, place, address } on success
 *  - Throws a GeolocationPositionError (with .code) on denial/failure
 */
export default function useGeoLocation() {
	const [ loading, setLoading ] = useState( false );

	async function detect() {
		if ( ! navigator.geolocation ) {
			throw new Error( 'geolocation-unavailable' );
		}

		setLoading( true );

		try {
			const position = await new Promise( ( resolve, reject ) => {
				navigator.geolocation.getCurrentPosition( resolve, reject, {
					timeout: 10000,
					maximumAge: 60000,
				} );
			} );

			const { latitude: lat, longitude: lng } = position.coords;
			return await reverseGeocode( lat, lng );
		} finally {
			setLoading( false );
		}
	}

	return { detect, loading };
}
