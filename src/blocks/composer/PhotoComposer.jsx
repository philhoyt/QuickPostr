import {
	useState,
	useRef,
	useEffect,
	useId,
	useMemo,
} from '@wordpress/element';
import { __, sprintf } from '@wordpress/i18n';
import { uploadMedia } from './api.js';
import { titleDateString } from './postDate.js';
import TagInput from './TagInput.jsx';
import { generateTitle } from './useAutoTitle.js';
import useBlobUrlCleanup from './hooks/useBlobUrlCleanup.js';
import useComposerSubmission from './hooks/useComposerSubmission.js';
import { buildPhotoPost } from './photoContent.js';
import MediaDropzone from './MediaDropzone.jsx';
import PhotoStripItem from './PhotoStripItem.jsx';
import { MAX_UPLOAD_BYTES } from './config.js';

/**
 * Validate a file: must be image/*, under MAX_UPLOAD_BYTES.
 * Returns an error string or null.
 * @param {File} f
 * @return {string|null} Error message, or null when the file is valid.
 */
function validateImageFile( f ) {
	if ( ! f.type.startsWith( 'image/' ) ) {
		return __( 'Please select image files only.', 'quickpostr' );
	}
	if ( f.size > MAX_UPLOAD_BYTES ) {
		const mb = Math.round( MAX_UPLOAD_BYTES / 1024 / 1024 );
		return sprintf(
			/* translators: %d: maximum file size in MB */
			__( 'File too large — maximum size is %d MB.', 'quickpostr' ),
			mb
		);
	}
	return null;
}

/**
 * Photo post composer.
 *
 * Flow: pick/drop one or more images → optional caption → upload → create post.
 * Single image → format:image + a core/image block in content (no featured image).
 * Multiple images (2+) → format:gallery + core/gallery block content.
 *
 * Each photo is tracked as a unified object:
 *   { file: File|null, preview: string, mediaId: number|null, sourceUrl: string|null, alt: string }
 *
 * Props:
 *   onSuccess    (wpPost) => void
 *   postDate     {string} — datetime-local value, '' for "now"
 *   initialPhoto {object|null} — a pre-loaded photo (e.g. a PWA-shared image),
 *                in the library-pick shape { file, preview, mediaId, sourceUrl, alt }
 * @param {Object}                                                            root0
 * @param {(post: Object) => void}                                            root0.onSuccess
 * @param {string}                                                            root0.postDate
 * @param {Object|null}                                                       root0.initialPhoto
 * @param {string}                                                            root0.title
 * @param {(title: string) => void}                                           root0.onTitleChange
 * @param {(state: {autoTitle: string, text: string, busy: boolean}) => void} root0.onStateChange
 * @param {() => Object}                                                      root0.collectExtensions
 */
export default function PhotoComposer( {
	onSuccess,
	postDate,
	initialPhoto,
	title,
	onTitleChange,
	onStateChange,
	collectExtensions,
} ) {
	// Per-photo state; the shape is documented on the component above.
	const [ photos, setPhotos ] = useState(
		initialPhoto ? [ initialPhoto ] : []
	);
	const [ caption, setCaption ] = useState( '' );
	const [ dragOverIndex, setDragOverIndex ] = useState( null );
	const {
		submit,
		submitting,
		error,
		setError,
		flash,
		submitLabel,
		termProps,
	} = useComposerSubmission( {
		onSuccess,
		postDate,
		title,
		onTitleChange,
		collectExtensions,
	} );

	const fileInputRef = useRef( null );
	const dragIndexRef = useRef( null );
	const browseRef = useRef( null );
	const stripRef = useRef( null );
	// Move buttons keyed `${ index }-prev` / `${ index }-next`.
	const moveRefs = useRef( {} );
	// Where focus should land after the next photos change: 'browse' once the
	// media is cleared, or { index, dir } after a reorder. The control that had
	// focus unmounts in both cases.
	const pendingFocus = useRef( null );
	const altIdBase = useId();

	const autoTitle = generateTitle(
		photos.length >= 2 ? 'gallery' : 'photo',
		'',
		caption,
		titleDateString( postDate )
	);

	// Keep the meta bar's title chip showing what PHP would generate, give
	// companion extensions the current text, and let both disable themselves
	// while a submit is in flight.
	useEffect( () => {
		onStateChange?.( { autoTitle, text: caption, busy: submitting } );
	}, [ autoTitle, caption, submitting, onStateChange ] );

	// Seed a pre-loaded photo (e.g. a PWA share) that resolves after mount.
	// Only fills an empty composer so it never clobbers a user's own pick.
	useEffect( () => {
		if ( initialPhoto ) {
			setPhotos( ( prev ) =>
				prev.length === 0 ? [ initialPhoto ] : prev
			);
		}
	}, [ initialPhoto ] );

	const previews = useMemo(
		() => photos.map( ( p ) => p.preview ),
		[ photos ]
	);
	useBlobUrlCleanup( previews );

	// Apply any focus request queued by clearFiles() / movePhoto() once the
	// new controls exist.
	useEffect( () => {
		const target = pendingFocus.current;
		if ( ! target ) {
			return;
		}
		pendingFocus.current = null;

		if ( target === 'browse' ) {
			browseRef.current?.focus();
			return;
		}

		const { index, dir } = target;
		const other = dir === 'prev' ? 'next' : 'prev';
		const button =
			moveRefs.current[ `${ index }-${ dir }` ] ??
			moveRefs.current[ `${ index }-${ other }` ];
		if ( button ) {
			button.focus();
		} else {
			stripRef.current?.focus();
		}
	}, [ photos ] );

	function setMoveRef( index, dir ) {
		return ( el ) => {
			const key = `${ index }-${ dir }`;
			if ( el ) {
				moveRefs.current[ key ] = el;
			} else {
				delete moveRefs.current[ key ];
			}
		};
	}

	function setAlt( index, alt ) {
		setPhotos( ( prev ) =>
			prev.map( ( p, i ) => ( i === index ? { ...p, alt } : p ) )
		);
	}

	function pickFiles( fileList ) {
		if ( ! fileList || fileList.length === 0 ) {
			return;
		}
		const incoming = Array.from( fileList );

		for ( const f of incoming ) {
			const validationError = validateImageFile( f );
			if ( validationError ) {
				setError( validationError );
				return;
			}
		}

		setError( null );
		setPhotos(
			incoming.map( ( f ) => ( {
				file: f,
				preview: URL.createObjectURL( f ),
				mediaId: null,
				sourceUrl: null,
				alt: '',
			} ) )
		);
	}

	function handleDropFiles( files ) {
		pickFiles(
			Array.from( files ).filter( ( f ) => f.type.startsWith( 'image/' ) )
		);
	}

	function clearFiles() {
		pendingFocus.current = 'browse';
		setPhotos( [] );
		if ( fileInputRef.current ) {
			fileInputRef.current.value = '';
		}
	}

	function openMediaLibrary() {
		const frame = window.wp?.media( {
			title: __( 'Select Photos', 'quickpostr' ),
			button: { text: __( 'Use selected photos', 'quickpostr' ) },
			multiple: true,
			library: { type: 'image' },
		} );

		if ( ! frame ) {
			return;
		}

		frame.on( 'select', () => {
			const attachments = frame.state().get( 'selection' ).toJSON();
			setError( null );
			setPhotos(
				attachments.map( ( a ) => ( {
					file: null,
					preview: a.sizes?.large?.url ?? a.url,
					mediaId: a.id,
					sourceUrl: a.url,
					alt: a.alt ?? '',
				} ) )
			);
		} );

		frame.open();
	}

	function movePhoto( fromIndex, toIndex ) {
		if ( fromIndex === toIndex ) {
			return;
		}
		pendingFocus.current = {
			index: toIndex,
			dir: toIndex > fromIndex ? 'next' : 'prev',
		};
		setPhotos( ( prev ) => {
			const next = [ ...prev ];
			const [ item ] = next.splice( fromIndex, 1 );
			next.splice( toIndex, 0, item );
			return next;
		} );
	}

	function handleSubmit() {
		if ( photos.length === 0 || submitting ) {
			return;
		}

		return submit( () => buildPhotoPost( photos, caption, uploadMedia ), {
			onReset: () => {
				setPhotos( [] ); // useBlobUrlCleanup revokes the blob URLs
				if ( fileInputRef.current ) {
					fileInputRef.current.value = '';
				}
				setCaption( '' );
			},
		} );
	}

	const showDropzone = photos.length === 0;
	const showSinglePreview = photos.length === 1;
	const showStrip = photos.length >= 2;

	return (
		<div className="qp-photo-composer">
			{ showDropzone && (
				<MediaDropzone
					kind="photo"
					label={ __( 'Drop photos here,', 'quickpostr' ) }
					icon={
						<>
							<rect
								x="3"
								y="3"
								width="18"
								height="18"
								rx="3"
								ry="3"
							/>
							<circle cx="8.5" cy="8.5" r="1.5" />
							<polyline points="21 15 16 10 5 21" />
						</>
					}
					accept="image/*"
					multiple
					fileInputRef={ fileInputRef }
					browseRef={ browseRef }
					onSelectFiles={ pickFiles }
					onDropFiles={ handleDropFiles }
					onOpenLibrary={ openMediaLibrary }
				/>
			) }

			{ showSinglePreview && (
				<div className="qp-photo-preview">
					<img
						src={ photos[ 0 ].preview }
						alt={ __( 'Preview', 'quickpostr' ) }
						className="qp-photo-preview__img"
					/>
					<button
						type="button"
						className="qp-photo-preview__remove"
						onClick={ clearFiles }
						aria-label={ __( 'Remove photo', 'quickpostr' ) }
						disabled={ submitting }
					>
						&#x2715;
					</button>
					<div className="qp-photo-alt">
						<label
							className="qp-photo-alt__label"
							htmlFor={ `${ altIdBase }-0` }
						>
							{ __( 'Alt text', 'quickpostr' ) }
						</label>
						<input
							id={ `${ altIdBase }-0` }
							type="text"
							className="qp-photo-alt__input"
							value={ photos[ 0 ].alt ?? '' }
							onChange={ ( e ) => setAlt( 0, e.target.value ) }
							placeholder={ __(
								'Describe the image for people who cannot see it',
								'quickpostr'
							) }
							disabled={ submitting }
						/>
					</div>
				</div>
			) }

			{ showStrip && (
				// tabIndex -1 so focus has somewhere to land after a reorder
				// leaves no move button at the new position.
				<div
					className="qp-photo-strip"
					ref={ stripRef }
					tabIndex={ -1 }
				>
					{ photos.map( ( photo, i ) => (
						<PhotoStripItem
							key={ photo.preview }
							photo={ photo }
							index={ i }
							count={ photos.length }
							isDragOver={ dragOverIndex === i }
							disabled={ submitting }
							onDragOver={ () => setDragOverIndex( i ) }
							onDrop={ () => {
								if ( dragIndexRef.current !== null ) {
									movePhoto( dragIndexRef.current, i );
								}
								setDragOverIndex( null );
							} }
							onDragStart={ () => {
								dragIndexRef.current = i;
							} }
							onDragEnd={ () => {
								dragIndexRef.current = null;
								setDragOverIndex( null );
							} }
							onMove={ movePhoto }
							setMoveRef={ setMoveRef }
							onAltChange={ ( alt ) => setAlt( i, alt ) }
						/>
					) ) }
					<button
						type="button"
						className="qp-photo-strip__clear"
						onClick={ clearFiles }
						aria-label={ __( 'Clear all photos', 'quickpostr' ) }
						disabled={ submitting }
					>
						{ __( 'Clear', 'quickpostr' ) }
					</button>
				</div>
			) }

			{ photos.length > 0 && (
				<textarea
					className="qp-photo-caption"
					placeholder={ __(
						'Add a caption… (optional)',
						'quickpostr'
					) }
					value={ caption }
					onChange={ ( e ) => setCaption( e.target.value ) }
					disabled={ submitting }
					rows={ 3 }
					aria-label={ __( 'Photo caption', 'quickpostr' ) }
				/>
			) }

			{ error && (
				<p className="qp-composer-error" role="alert">
					{ error }
				</p>
			) }

			<footer className="qp-composer__actions">
				{ photos.length > 0 && <TagInput { ...termProps } /> }
				<button
					className="qp-composer-submit"
					onClick={ handleSubmit }
					disabled={ photos.length === 0 }
					aria-disabled={ submitting }
					type="button"
				>
					{ submitting
						? __( 'Publishing…', 'quickpostr' )
						: submitLabel }
				</button>
			</footer>

			{ flash && (
				<div className="qp-composer-flash" role="status">
					{ __( 'Posted!', 'quickpostr' ) }
				</div>
			) }
		</div>
	);
}
