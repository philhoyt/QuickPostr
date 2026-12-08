import { useState, useEffect, useRef, useCallback } from '@wordpress/element';
import { __, sprintf } from '@wordpress/i18n';
import { speak } from '@wordpress/a11y';
import TextComposer from './TextComposer.jsx';
import PhotoComposer from './PhotoComposer.jsx';
import VideoComposer from './VideoComposer.jsx';
import LinkComposer from './LinkComposer.jsx';
import DateChip from './components/DateChip.jsx';
import { formatForDisplay } from './postDate.js';
import GeoChip from './components/GeoChip.jsx';
import TitleChip from './components/TitleChip.jsx';
import usePwaShare from './usePwaShare.js';
import useExtensions from './useExtensions.js';
import ExtensionChips from './ExtensionChips.jsx';
import ExtensionTray from './ExtensionTray.jsx';
import {
	collectExtensionFields,
	resetValues,
	seedValues,
} from './extensions/collect.js';

const config = window.quickpostrConfig ?? {};

/**
 * Front-end composer root.
 *
 * Renders the mode bar (Status / Photo / Video / Link) and the active composer.
 * On success, reloads the page so the theme's Query Loop reflects the new post.
 *
 * Editing an existing post is handled by the WordPress editor — the Post
 * Actions block links there directly — so the composer only creates posts.
 */
export default function Composer() {
	const initialMode = config.blockAttrs?.defaultMode ?? 'status';
	const [ mode, setMode ] = useState( initialMode );
	const sharedPhoto = usePwaShare();

	// A photo shared into QuickPostr (via the PWA share target) forces photo mode.
	useEffect( () => {
		if ( sharedPhoto ) {
			setMode( 'photo' );
		}
	}, [ sharedPhoto ] );
	const [ geoData, setGeoData ] = useState( {
		lat: null,
		lng: null,
		place: '',
		address: '',
		active: false,
	} );

	// '' means "now" — no date param is sent unless the user picks one.
	const [ postDate, setPostDate ] = useState( '' );

	// '' means "no override" — PHP generates the canonical title. Held here
	// rather than inside each composer so the title chip can live in the meta
	// bar alongside the date and location chips.
	const [ titleOverride, setTitleOverride ] = useState( '' );

	// What the active composer reports back for the meta bar: the title PHP
	// would generate from the current content, and whether a submit is in
	// flight. One prop rather than several so each composer needs a single
	// effect to keep it current.
	const [ composerState, setComposerState ] = useState( {
		autoTitle: '',
		text: '',
		busy: false,
	} );
	const handleComposerState = useCallback( ( next ) => {
		setComposerState( next );
	}, [] );

	// Companion extensions. Their values live here, like the title and date,
	// so a chip's state survives a mode switch and every composer can send it.
	// Seeding runs in an effect because a companion may register after mount.
	const extensions = useExtensions();
	const [ extValues, setExtValues ] = useState( {} );
	useEffect( () => {
		setExtValues( ( current ) => seedValues( extensions, current ) );
	}, [ extensions ] );
	const setExtValue = useCallback( ( name, value ) => {
		setExtValues( ( current ) => ( {
			...current,
			[ name ]:
				typeof value === 'function' ? value( current[ name ] ) : value,
		} ) );
	}, [] );

	// Only one chip panel may be open at a time: they are absolutely positioned
	// over the same strip, so two open at once overlap.
	const [ openChip, setOpenChip ] = useState( null );
	const metaBarRef = useRef( null );

	const toggleChip = useCallback( ( name ) => {
		setOpenChip( ( current ) => ( current === name ? null : name ) );
	}, [] );

	// What every companion chip and tray sees of the composer. Read-only by
	// design: a companion changes the post through its own value, not by
	// reaching into the built-in chips.
	const extensionContext = {
		mode,
		text: composerState.text,
		geo: geoData,
		date: postDate,
		busy: composerState.busy,
	};

	// Handed to the active composer so the submit body carries every
	// extension's serialized value under quickpostr_ext.
	const collectExtensions = useCallback(
		() => collectExtensionFields( extensions, extValues, mode ),
		[ extensions, extValues, mode ]
	);

	// Clicking anywhere outside the meta bar closes whichever panel is open.
	useEffect( () => {
		if ( ! openChip ) {
			return undefined;
		}
		function handlePointerDown( event ) {
			if ( ! metaBarRef.current?.contains( event.target ) ) {
				setOpenChip( null );
			}
		}
		document.addEventListener( 'mousedown', handlePointerDown );
		document.addEventListener( 'touchstart', handlePointerDown );
		return () => {
			document.removeEventListener( 'mousedown', handlePointerDown );
			document.removeEventListener( 'touchstart', handlePointerDown );
		};
	}, [ openChip ] );

	// A draft with a future date is not scheduled, so the chip must not imply it.
	const canSchedule =
		( config.settings?.defaultStatus ?? 'publish' ) === 'publish';

	// Set when WordPress schedules the post instead of publishing it.
	const [ scheduledPost, setScheduledPost ] = useState( null );
	const scheduledNoticeRef = useRef( null );

	// Move focus to the notice so the outcome is announced rather than silently
	// replacing the composer.
	useEffect( () => {
		if ( scheduledPost ) {
			scheduledNoticeRef.current?.focus();
		}
	}, [ scheduledPost ] );

	const user = config.currentUser ?? {};
	const avatarUrl = user.avatarUrls?.[ '48' ];
	const initials = ( user.name ?? '?' )
		.split( ' ' )
		.map( ( w ) => w[ 0 ] )
		.slice( 0, 2 )
		.join( '' )
		.toUpperCase();

	function handleSuccess( wpPost ) {
		// Never carry a chosen date or title over to the next post. Extension
		// values follow the same rule unless the companion asked to persist.
		setPostDate( '' );
		setTitleOverride( '' );
		setExtValues( ( current ) => resetValues( extensions, current ) );
		setOpenChip( null );

		// A scheduled post will not appear in the theme's Query Loop yet, so
		// reloading would look like the post vanished. Say what happened instead.
		if ( wpPost?.status === 'future' ) {
			speak(
				sprintf(
					/* translators: %s: the date and time the post is scheduled for. */
					__( 'Scheduled for %s.', 'quickpostr' ),
					formatForDisplay( wpPost.date )
				)
			);
			setScheduledPost( wpPost );
			return;
		}

		// The composers' visual "Posted!" flash is gone before the reload lands,
		// so announce the outcome directly.
		speak( __( 'Posted.', 'quickpostr' ) );

		// Reload so the theme's Query Loop reflects the new post.
		window.location.reload();
	}

	function handleSelectMode( nextMode ) {
		// Switching tabs must never be a dead end behind the notice.
		setScheduledPost( null );
		setMode( nextMode );
	}

	function handleGeoLocationSelect( result ) {
		setGeoData( { ...result, active: true } );
	}

	function handleGeoDismiss() {
		setGeoData( {
			lat: null,
			lng: null,
			place: '',
			address: '',
			active: false,
		} );
	}

	return (
		<div className="qp-composer">
			<header className="qp-composer__header">
				<div className="qp-composer__identity">
					<div className="qp-composer__avatar" aria-hidden="true">
						{ avatarUrl ? (
							<img
								src={ avatarUrl }
								alt=""
								width="32"
								height="32"
							/>
						) : (
							<span>{ initials }</span>
						) }
					</div>
					<span className="qp-composer__user-name">
						{ user.name }
					</span>
				</div>
			</header>

			<div
				className="qp-composer__mode-bar"
				role="group"
				aria-label={ __( 'Post type', 'quickpostr' ) }
			>
				{ [ 'status', 'photo', 'video', 'link' ].map( ( m ) => (
					<button
						key={ m }
						aria-pressed={ mode === m }
						className={ `qp-composer__mode-btn${
							mode === m ? ' qp-composer__mode-btn--active' : ''
						}` }
						onClick={ () => handleSelectMode( m ) }
						type="button"
					>
						{
							{
								status: __( 'Status', 'quickpostr' ),
								photo: __( 'Photo', 'quickpostr' ),
								video: __( 'Video', 'quickpostr' ),
								link: __( 'Link', 'quickpostr' ),
							}[ m ]
						}
					</button>
				) ) }
			</div>

			<div className="qp-composer__meta-bar" ref={ metaBarRef }>
				<TitleChip
					value={ titleOverride }
					onChange={ setTitleOverride }
					autoTitle={ composerState.autoTitle }
					disabled={ composerState.busy }
					isOpen={ openChip === 'title' }
					onToggle={ () => toggleChip( 'title' ) }
				/>
				<DateChip
					value={ postDate }
					onChange={ setPostDate }
					canSchedule={ canSchedule }
					isOpen={ openChip === 'date' }
					onToggle={ () => toggleChip( 'date' ) }
				/>
				<GeoChip
					geoData={ geoData }
					onLocationSelect={ handleGeoLocationSelect }
					onDismiss={ handleGeoDismiss }
					isOpen={ openChip === 'geo' }
					onToggle={ () => toggleChip( 'geo' ) }
				/>
				<ExtensionChips
					extensions={ extensions }
					extValues={ extValues }
					setExtValue={ setExtValue }
					openChip={ openChip }
					toggleChip={ toggleChip }
					context={ extensionContext }
					configs={ config.extensions }
				/>
			</div>

			<ExtensionTray
				extensions={ extensions }
				extValues={ extValues }
				setExtValue={ setExtValue }
				context={ extensionContext }
				configs={ config.extensions }
				hidden={ !! scheduledPost }
			/>

			{ scheduledPost && (
				<div
					className="qp-composer-scheduled"
					role="status"
					ref={ scheduledNoticeRef }
					tabIndex={ -1 }
				>
					<p className="qp-composer-scheduled__text">
						{ sprintf(
							/* translators: %s: the date and time the post is scheduled for. */
							__( 'Scheduled for %s.', 'quickpostr' ),
							formatForDisplay( scheduledPost.date )
						) }
					</p>
					<button
						type="button"
						className="qp-composer-scheduled__again"
						onClick={ () => setScheduledPost( null ) }
					>
						{ __( 'Write another', 'quickpostr' ) }
					</button>
				</div>
			) }

			<div className="qp-composer__body" hidden={ !! scheduledPost }>
				{ mode === 'status' && (
					<TextComposer
						onSuccess={ handleSuccess }
						geoData={ geoData }
						collectExtensions={ collectExtensions }
						postDate={ postDate }
						title={ titleOverride }
						onTitleChange={ setTitleOverride }
						onStateChange={ handleComposerState }
					/>
				) }
				{ mode === 'photo' && (
					<PhotoComposer
						onSuccess={ handleSuccess }
						geoData={ geoData }
						collectExtensions={ collectExtensions }
						postDate={ postDate }
						initialPhoto={ sharedPhoto }
						title={ titleOverride }
						onTitleChange={ setTitleOverride }
						onStateChange={ handleComposerState }
					/>
				) }
				{ mode === 'video' && (
					<VideoComposer
						onSuccess={ handleSuccess }
						geoData={ geoData }
						collectExtensions={ collectExtensions }
						postDate={ postDate }
						title={ titleOverride }
						onTitleChange={ setTitleOverride }
						onStateChange={ handleComposerState }
					/>
				) }
				{ mode === 'link' && (
					<LinkComposer
						onSuccess={ handleSuccess }
						geoData={ geoData }
						collectExtensions={ collectExtensions }
						postDate={ postDate }
						title={ titleOverride }
						onTitleChange={ setTitleOverride }
						onStateChange={ handleComposerState }
					/>
				) }
			</div>
		</div>
	);
}
