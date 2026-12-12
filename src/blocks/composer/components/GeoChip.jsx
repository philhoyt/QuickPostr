import { useState, useRef, useEffect } from '@wordpress/element';
import { __, sprintf } from '@wordpress/i18n';
import { speak } from '@wordpress/a11y';
import useGeoLocation from '../hooks/useGeoLocation.js';
import useNominatimSearch from '../hooks/useNominatimSearch.js';
import { usesNominatim } from '../hooks/geocode.js';
import MetaChip from './MetaChip.jsx';
import { geoErrorMessage, resultLabel } from './geoFormat.js';

/**
 * Search field and button. Searching runs on Enter or the button only.
 *
 * @param {Object}                      props
 * @param {{current: HTMLElement|null}} props.inputRef      Ref for the field, focused as the panel opens.
 * @param {string}                      props.query         Current query.
 * @param {boolean}                     props.loading       Whether a search is in flight.
 * @param {(event: Event) => void}      props.onQueryChange Field change handler.
 * @param {() => void}                  props.onSearch      Run the search.
 */
function GeoSearchForm( {
	inputRef,
	query,
	loading,
	onQueryChange,
	onSearch,
} ) {
	function handleKeyDown( event ) {
		if ( event.key === 'Enter' ) {
			event.preventDefault();
			onSearch();
		}
	}

	return (
		<div className="qp-geo-search">
			<input
				ref={ inputRef }
				type="search"
				className="qp-geo-search__input"
				placeholder={ __( 'Search for a place…', 'quickpostr' ) }
				value={ query }
				onChange={ onQueryChange }
				onKeyDown={ handleKeyDown }
				aria-label={ __( 'Search location', 'quickpostr' ) }
				enterKeyHint="search"
			/>
			<button
				type="button"
				className="qp-geo-search__button"
				onClick={ onSearch }
				disabled={ ! query.trim() || loading }
			>
				{ __( 'Search', 'quickpostr' ) }
			</button>
		</div>
	);
}

/**
 * Search results as buttons, plus the OpenStreetMap attribution Nominatim's
 * usage policy requires wherever its results are shown.
 *
 * @param {Object}              props
 * @param {Array<Object>}       props.results  Geocoding results.
 * @param {(r: Object) => void} props.onSelect Commit a result.
 */
function GeoResultsList( { results, onSelect } ) {
	if ( results.length === 0 ) {
		return null;
	}

	return (
		<>
			<ul
				className="qp-geo-search__results"
				aria-label={ __( 'Location suggestions', 'quickpostr' ) }
			>
				{ results.map( ( result, index ) => (
					<li key={ index } className="qp-geo-search__result">
						<button
							type="button"
							className="qp-geo-search__result-btn"
							onClick={ () => onSelect( result ) }
						>
							{ resultLabel( result ) }
						</button>
					</li>
				) ) }
			</ul>
			{ usesNominatim() && (
				<p className="qp-geo-search__attribution">
					{ '© ' }
					<a
						href="https://www.openstreetmap.org/copyright"
						target="_blank"
						rel="noopener noreferrer"
					>
						{ __( 'OpenStreetMap contributors', 'quickpostr' ) }
					</a>
				</p>
			) }
		</>
	);
}

/**
 * Location control for the composer meta bar.
 *
 * The button is always mounted and acts purely as a toggle: click to open the
 * panel, click again to close it. It never unmounts, and opening it does not
 * commit anything — the attached location only changes when the user detects,
 * picks a result, or clears it.
 *
 * Open state is owned by the composer so only one chip panel is ever open —
 * the panels are absolutely positioned over the same strip and would otherwise
 * overlap each other.
 *
 * Detection lives inside the panel rather than on the button, so a failed or
 * blocked detect leaves the button exactly where it was. Note that browsers
 * refuse geolocation outside a secure context, so on an http:// site detect
 * always fails instantly with a permission error.
 *
 * Props:
 *   geoData          { lat, lng, place, address, active }
 *   onLocationSelect ({ lat, lng, place, address }) => void
 *   onDismiss        () => void
 *   isOpen           {boolean} — whether this chip's panel is the open one
 *   onToggle         () => void
 * @param {Object}                                                                         root0
 * @param {Object}                                                                         root0.geoData
 * @param {(location: {lat: number, lng: number, place: string, address: string}) => void} root0.onLocationSelect
 * @param {() => void}                                                                     root0.onDismiss
 * @param {boolean}                                                                        root0.isOpen
 * @param {() => void}                                                                     root0.onToggle
 */
export default function GeoChip( {
	geoData,
	onLocationSelect,
	onDismiss,
	isOpen = false,
	onToggle,
} ) {
	const [ query, setQuery ] = useState( '' );
	const [ error, setError ] = useState( '' );
	const { detect, loading: detecting } = useGeoLocation();
	const { results, loading, hasSearched, search, clearResults } =
		useNominatimSearch();

	const noResults =
		! loading && hasSearched && !! query.trim() && results.length === 0;

	// A live region mounted together with its text is often not announced,
	// so search status goes through speak()'s persistent region instead.
	useEffect( () => {
		if ( loading ) {
			speak( __( 'Searching…', 'quickpostr' ) );
		} else if ( noResults ) {
			speak( __( 'No results found.', 'quickpostr' ) );
		}
	}, [ loading, noResults ] );
	const toggleRef = useRef( null );
	const searchRef = useRef( null );

	if ( ! window.quickpostrConfig?.geoTagrActive ) {
		return null;
	}

	const hasLocation =
		geoData?.active && ( geoData.lat !== null || !! geoData.place );
	const label = hasLocation
		? geoData.place || __( 'Location added', 'quickpostr' )
		: __( 'Location', 'quickpostr' );

	function commit( result ) {
		onLocationSelect( result );
		setQuery( '' );
		setError( '' );
		clearResults();
		if ( isOpen ) {
			onToggle?.();
		}
		toggleRef.current?.focus();
	}

	async function handleDetect() {
		if ( detecting ) {
			return;
		}
		setError( '' );
		try {
			commit( await detect() );
		} catch ( err ) {
			setError( geoErrorMessage( err ) );
		}
	}

	// Typing only updates the field. Geocoding runs on Enter or the Search
	// button: Nominatim's usage policy forbids search-as-you-type, and an
	// explicit search also stops every keystroke leaking to a third party.
	function handleSearchChange( event ) {
		const value = event.target.value;
		setQuery( value );
		if ( ! value.trim() ) {
			clearResults();
		}
	}

	function runSearch() {
		const bias =
			geoData?.lat !== null && geoData?.lat !== undefined
				? { lat: geoData.lat, lng: geoData.lng }
				: null;
		search( query, bias );
	}

	function handleUseTypedName() {
		commit( {
			lat: geoData?.lat ?? null,
			lng: geoData?.lng ?? null,
			place: query.trim(),
			address: geoData?.address ?? '',
		} );
	}

	function handleClear() {
		setQuery( '' );
		setError( '' );
		clearResults();
		onDismiss();
		toggleRef.current?.focus();
	}

	return (
		<MetaChip
			modifier="geo"
			isOpen={ isOpen }
			onToggle={ onToggle }
			isSet={ hasLocation }
			label={ label }
			toggleLabel={
				hasLocation
					? sprintf(
							/* translators: %s: the attached place name. */
							__( 'Location: %s. Change it.', 'quickpostr' ),
							label
						)
					: __( 'Add location', 'quickpostr' )
			}
			icon={
				<>
					<path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7z" />
					<circle cx="12" cy="9" r="2.5" />
				</>
			}
			clearLabel={ __( 'Remove location', 'quickpostr' ) }
			onClear={ handleClear }
			toggleRef={ toggleRef }
			focusRef={ searchRef }
		>
			<button
				type="button"
				className="qp-chip__panel-action qp-geo-chip__detect"
				onClick={ handleDetect }
				aria-disabled={ detecting }
			>
				{ detecting
					? __( 'Detecting…', 'quickpostr' )
					: __( 'Use my current location', 'quickpostr' ) }
			</button>

			{ error && (
				<p className="qp-geo-error" role="alert">
					{ error }
				</p>
			) }

			<GeoSearchForm
				inputRef={ searchRef }
				query={ query }
				loading={ loading }
				onQueryChange={ handleSearchChange }
				onSearch={ runSearch }
			/>

			{ loading && (
				<p className="qp-geo-search__loading">
					{ __( 'Searching…', 'quickpostr' ) }
				</p>
			) }

			{ noResults && (
				<p className="qp-geo-search__no-results">
					{ __( 'No results found.', 'quickpostr' ) }
				</p>
			) }

			<GeoResultsList results={ results } onSelect={ commit } />

			{ query.trim() && (
				<button
					type="button"
					className={ `qp-geo-search__use-name${
						results.length > 0
							? ' qp-geo-search__use-name--has-results'
							: ''
					}` }
					onClick={ handleUseTypedName }
				>
					{ sprintf(
						/* translators: %s: typed place name */
						__( 'Use "%s" as place name', 'quickpostr' ),
						query.trim()
					) }
				</button>
			) }
		</MetaChip>
	);
}
