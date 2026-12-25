import { useState, useEffect, useRef, useCallback } from '@wordpress/element';
import { __, sprintf } from '@wordpress/i18n';
import { speak } from '@wordpress/a11y';
import TextComposer from './TextComposer.jsx';
import PhotoComposer from './PhotoComposer.jsx';
import VideoComposer from './VideoComposer.jsx';
import LinkComposer from './LinkComposer.jsx';
import ComposerIdentity from './ComposerIdentity.jsx';
import ModeBar from './ModeBar.jsx';
import ScheduledNotice from './ScheduledNotice.jsx';
import DateChip from './components/DateChip.jsx';
import { formatForDisplay } from './postDate.js';
import TitleChip from './components/TitleChip.jsx';
import usePwaShare from './usePwaShare.js';
import useExtensions from './useExtensions.js';
import useExtensionValues from './hooks/useExtensionValues.js';
import ExtensionChip from './ExtensionChip.jsx';
import { orderChips } from './extensions/chipOrder.js';
import ExtensionTray from './ExtensionTray.jsx';
import {
	collectExtensionFields,
	hasStandaloneValue,
	valueFor,
} from './extensions/collect.js';
import { config } from './config.js';

/**
 * The composer for each mode in modes.js.
 */
const COMPOSERS = {
	status: TextComposer,
	photo: PhotoComposer,
	video: VideoComposer,
	link: LinkComposer,
};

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

	// Companion extensions and their values.
	const extensions = useExtensions();
	const { extValues, setExtValue, resetExtValues } =
		useExtensionValues( extensions );

	// Only one chip panel may be open at a time: they are absolutely positioned
	// over the same strip, so two open at once overlap.
	const [ openChip, setOpenChip ] = useState( null );
	const metaBarRef = useRef( null );

	const toggleChip = useCallback( ( name ) => {
		setOpenChip( ( current ) => ( current === name ? null : name ) );
	}, [] );

	// What every companion chip and tray sees of the composer. Read-only by
	// design: a companion changes the post through its own value, not by
	// reaching into the built-in chips. Location is itself an extension
	// (extensions/geo.js), so its value is read back out of the same map.
	const extensionContext = {
		mode,
		text: composerState.text,
		geo: valueFor( extensions, extValues, 'geo' ),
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

	function handleSuccess( wpPost ) {
		// Never carry a chosen date or title over to the next post. Extension
		// values follow the same rule unless the companion asked to persist.
		setPostDate( '' );
		setTitleOverride( '' );
		resetExtValues();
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

	// Every composer takes the same props; only the photo composer also takes
	// a PWA-shared photo.
	const ActiveComposer = COMPOSERS[ mode ];
	const composerProps = {
		onSuccess: handleSuccess,
		collectExtensions,
		postDate,
		title: titleOverride,
		onTitleChange: setTitleOverride,
		onStateChange: handleComposerState,
		// A standalone extension's value is a post in its own right, so the
		// status composer may submit with an empty body.
		canPostWithoutText: hasStandaloneValue( extensions, extValues, mode ),
		...( mode === 'photo' ? { initialPhoto: sharedPhoto } : {} ),
	};

	// Built-ins first, then companions by priority: the order the bar has
	// when the site has saved none under Settings > QuickPostr > Chip Order.
	const chips = orderChips(
		[
			{
				key: 'title',
				node: (
					<TitleChip
						key="title"
						value={ titleOverride }
						onChange={ setTitleOverride }
						autoTitle={ composerState.autoTitle }
						disabled={ composerState.busy }
						isOpen={ openChip === 'title' }
						onToggle={ () => toggleChip( 'title' ) }
					/>
				),
			},
			{
				key: 'date',
				node: (
					<DateChip
						key="date"
						value={ postDate }
						onChange={ setPostDate }
						canSchedule={ canSchedule }
						isOpen={ openChip === 'date' }
						onToggle={ () => toggleChip( 'date' ) }
					/>
				),
			},
			...extensions.map( ( extension ) => ( {
				key: extension.name,
				node: (
					<ExtensionChip
						key={ `ext:${ extension.name }` }
						extension={ extension }
						extensions={ extensions }
						extValues={ extValues }
						setExtValue={ setExtValue }
						openChip={ openChip }
						toggleChip={ toggleChip }
						context={ extensionContext }
						configs={ config.extensions }
					/>
				),
			} ) ),
		],
		config.chipOrder
	);

	return (
		<div className="qp-composer">
			<header className="qp-composer__header">
				<ComposerIdentity user={ config.currentUser ?? {} } />
			</header>

			<ModeBar mode={ mode } onSelect={ handleSelectMode } />

			<div className="qp-composer__meta-bar" ref={ metaBarRef }>
				{ chips.map( ( chip ) => chip.node ) }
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
				<ScheduledNotice
					post={ scheduledPost }
					onWriteAnother={ () => setScheduledPost( null ) }
				/>
			) }

			<div className="qp-composer__body" hidden={ !! scheduledPost }>
				{ ActiveComposer && <ActiveComposer { ...composerProps } /> }
			</div>
		</div>
	);
}
