import { __ } from '@wordpress/i18n';
import GeoChip from '../components/GeoChip.jsx';

/**
 * Location as a first-party extension, for GeoTagr versions before 0.11.0.
 *
 * GeoTagr's chip was the composer's first companion integration, hardcoded
 * into four files. It then went through the same registry a third-party
 * companion uses, and since GeoTagr 0.11.0 it ships with GeoTagr itself:
 * `window.quickpostrConfig.geoTagrRegistersExtension` says so, and this
 * fallback stands down. The PHP half is QuickPostr_Extensions::register_geo().
 */

/** The value before a location is attached, and after it is cleared. */
export const EMPTY_GEO = {
	lat: null,
	lng: null,
	place: '',
	address: '',
	active: false,
};

/**
 * Whether the value carries nothing worth sending.
 *
 * An active-but-empty state (geolocation failed, nothing typed) is not a
 * location to save, and a dismissed chip is not one either.
 *
 * @param {Object} value
 * @return {boolean} True when there is neither a coordinate nor a place name.
 */
export function isGeoEmpty( value ) {
	if ( ! value?.active ) {
		return true;
	}
	const hasCoords = value.lat !== null && value.lat !== undefined;
	const hasPlace = !! value.place?.trim();
	return ! hasCoords && ! hasPlace;
}

/**
 * The quickpostr_ext.geo payload.
 *
 * Coordinates are omitted rather than sent as null when geolocation failed:
 * the schema types them as numbers, so null would fail validation, and a
 * (float) cast of null would tag the post at 0,0. Empty strings are omitted
 * for the same reason the old field omitted them: nothing to write.
 *
 * @param {Object} value
 * @return {Object} Some of lat, lng, place, address.
 */
export function serializeGeo( value ) {
	const geo = {};
	if ( value.lat !== null && value.lat !== undefined ) {
		geo.lat = value.lat;
		geo.lng = value.lng;
	}
	if ( value.place ) {
		geo.place = value.place;
	}
	if ( value.address ) {
		geo.address = value.address;
	}
	return geo;
}

/**
 * Adapter from the extension contract to GeoChip's existing props.
 *
 * @param {Object}              props
 * @param {Object}              props.value
 * @param {(v: Object) => void} props.setValue
 * @param {boolean}             props.isOpen
 * @param {() => void}          props.onToggle
 */
function GeoExtensionChip( { value, setValue, isOpen, onToggle } ) {
	return (
		<GeoChip
			geoData={ value }
			onLocationSelect={ ( result ) =>
				setValue( { ...result, active: true } )
			}
			onDismiss={ () => setValue( EMPTY_GEO ) }
			isOpen={ isOpen }
			onToggle={ onToggle }
		/>
	);
}

/**
 * Register the geo extension when GeoTagr is active and does not do so itself.
 *
 * Location keeps its place after the title and date chips (priority 25) and
 * persists across posts, as it did before it became an extension: publishing
 * reloads the page anyway, and after a scheduled post the location stays.
 *
 * @param {Object} [registry=window.quickpostr]     The extension registry.
 * @param {Object} [config=window.quickpostrConfig] The composer config.
 * @return {boolean} Whether the extension was registered.
 */
export function registerGeoExtension(
	registry = window.quickpostr,
	config = window.quickpostrConfig
) {
	if (
		! config?.geoTagrActive ||
		config?.geoTagrRegistersExtension ||
		! registry
	) {
		return false;
	}
	return registry.registerExtension( 'geo', {
		label: __( 'Location', 'quickpostr' ),
		priority: 25,
		initialValue: () => EMPTY_GEO,
		isEmpty: isGeoEmpty,
		serialize: serializeGeo,
		persist: true,
		chip: GeoExtensionChip,
	} );
}
