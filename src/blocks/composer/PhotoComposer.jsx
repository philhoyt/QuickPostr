import { useState, useRef, useEffect, useId } from '@wordpress/element';
import { __, sprintf } from '@wordpress/i18n';
import { createPost, uploadMedia, buildQuickpostrFields } from './api.js';
import { toRestDate, titleDateString } from './postDate.js';
import TagInput from './TagInput.jsx';
import { generateTitle } from './useAutoTitle.js';
import {
	buildSinglePhotoContent,
	escapeAttr,
	resolveAlt,
} from './photoContent.js';

const config = window.quickpostrConfig ?? {};
const MAX_BYTES = config.maxUploadSize ?? 10 * 1024 * 1024; // 10 MB fallback

/**
 * Build serialized gallery block content as a core/gallery block with the
 * QuickPostr Slider block style. The output matches core/gallery save() for
 * WP 6.7+ (nested-images format) so the block editor validates cleanly.
 * @param {Array<{id: number, source_url: string, alt?: string}>} mediaItems
 * @param {string}                                                captionText
 * @return {string} Serialized gallery block markup.
 */
function buildGalleryContent( mediaItems, captionText ) {
	const innerBlocks = mediaItems
		.map(
			( m ) =>
				`<!-- wp:image {"id":${ m.id },"sizeSlug":"large","linkDestination":"none"} -->\n` +
				`<figure class="wp-block-image size-large"><img src="${
					m.source_url
				}" alt="${ escapeAttr(
					resolveAlt( m.alt, captionText )
				) }" class="wp-image-${ m.id }"/></figure>\n` +
				`<!-- /wp:image -->`
		)
		.join( '\n' );

	const gallery =
		`<!-- wp:gallery {"linkTo":"none","imageCrop":false,"className":"is-style-quickpostr-slider"} -->\n` +
		`<figure class="wp-block-gallery has-nested-images columns-default is-style-quickpostr-slider">` +
		innerBlocks +
		`</figure>\n` +
		`<!-- /wp:gallery -->`;

	if ( captionText.trim() ) {
		return (
			gallery +
			`\n<!-- wp:paragraph --><p>${ captionText }</p><!-- /wp:paragraph -->`
		);
	}
	return gallery;
}

/**
 * Validate a file: must be image/*, under MAX_BYTES.
 * Returns an error string or null.
 * @param {File} f
 * @return {string|null} Error message, or null when the file is valid.
 */
function validateImageFile( f ) {
	if ( ! f.type.startsWith( 'image/' ) ) {
		return __( 'Please select image files only.', 'quickpostr' );
	}
	if ( f.size > MAX_BYTES ) {
		const mb = Math.round( MAX_BYTES / 1024 / 1024 );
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
 *   onSuccess    (wpPost, mediaUrl) => void
 *   geoData      {object} — location data from Composer root
 *   postDate     {string} — datetime-local value, '' for "now"
 *   initialPhoto {object|null} — a pre-loaded photo (e.g. a PWA-shared image),
 *                in the library-pick shape { file, preview, mediaId, sourceUrl }
 * @param {Object}                                                            root0
 * @param {(post: Object, mediaUrl: string) => void}                          root0.onSuccess
 * @param {Object}                                                            root0.geoData
 * @param {string}                                                            root0.postDate
 * @param {Object|null}                                                       root0.initialPhoto
 * @param {string}                                                            root0.title
 * @param {(title: string) => void}                                           root0.onTitleChange
 * @param {(state: {autoTitle: string, text: string, busy: boolean}) => void} root0.onStateChange
 * @param {() => Object}                                                      root0.collectExtensions
 */
export default function PhotoComposer( {
	onSuccess,
	geoData,
	postDate,
	initialPhoto,
	title,
	onTitleChange,
	onStateChange,
	collectExtensions,
} ) {
	// Unified per-photo state: { file, preview, mediaId, sourceUrl }
	const [ photos, setPhotos ] = useState(
		initialPhoto ? [ initialPhoto ] : []
	);
	const [ caption, setCaption ] = useState( '' );
	const [ dragging, setDragging ] = useState( false );
	const [ dragOverIndex, setDragOverIndex ] = useState( null );
	const [ selectedTags, setSelectedTags ] = useState( [] );
	const [ selectedCategories, setSelectedCategories ] = useState(
		config.settings?.defaultCategory
			? [ config.settings.defaultCategory ]
			: []
	);
	const [ submitting, setSubmitting ] = useState( false );
	const [ error, setError ] = useState( null );
	const [ flash, setFlash ] = useState( false );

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
	const defaultStatus = config.settings?.defaultStatus ?? 'publish';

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

	// Revoke blob object URLs on photos change or unmount.
	useEffect( () => {
		return () => {
			photos.forEach( ( p ) => {
				if ( p.preview.startsWith( 'blob:' ) ) {
					URL.revokeObjectURL( p.preview );
				}
			} );
		};
	}, [ photos ] );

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

	function handleInputChange( e ) {
		pickFiles( e.target.files );
	}

	function handleDrop( e ) {
		e.preventDefault();
		setDragging( false );
		const imageFiles = Array.from( e.dataTransfer.files ).filter( ( f ) =>
			f.type.startsWith( 'image/' )
		);
		pickFiles( imageFiles );
	}

	function handleDragOver( e ) {
		e.preventDefault();
		setDragging( true );
	}

	function handleDragLeave() {
		setDragging( false );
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

	async function handleSubmit() {
		if ( photos.length === 0 || submitting ) {
			return;
		}

		const date = toRestDate( postDate );
		setSubmitting( true );
		setError( null );

		try {
			let wpPost;
			const isGallery = photos.length >= 2;
			const isFromFiles = photos.length > 0 && photos[ 0 ].file !== null;

			if ( isGallery ) {
				// Gallery: use uploaded files or already-uploaded library items.
				const mediaItems = isFromFiles
					? (
							await Promise.all(
								photos.map( ( p ) =>
									uploadMedia(
										p.file,
										resolveAlt( p.alt, caption )
									)
								)
							)
						).map( ( m, i ) => ( {
							id: m.id,
							source_url: m.source_url,
							alt: photos[ i ].alt,
						} ) )
					: photos.map( ( p ) => ( {
							id: p.mediaId,
							source_url: p.sourceUrl,
							alt: p.alt,
						} ) );

				const baseFields = {
					title: title.trim(),
					content: buildGalleryContent( mediaItems, caption ),
					status: defaultStatus,
					format: 'gallery',
					tags: selectedTags,
					categories: selectedCategories,
					meta: { _quickpostr_post: '1' },
					...buildQuickpostrFields( geoData ),
					...( collectExtensions?.() ?? {} ),
					...( date ? { date } : {} ),
				};
				wpPost = await createPost( baseFields );

				onSuccess?.(
					wpPost,
					mediaItems[ 0 ]?.source_url ?? photos[ 0 ]?.preview ?? ''
				);
			} else {
				// Single image: upload the file or use the library item.
				let mediaId, mediaUrl;

				if ( isFromFiles ) {
					const media = await uploadMedia(
						photos[ 0 ].file,
						resolveAlt( photos[ 0 ].alt, caption )
					);
					mediaId = media.id;
					mediaUrl = media.source_url;
				} else {
					mediaId = photos[ 0 ].mediaId;
					mediaUrl = photos[ 0 ].sourceUrl;
				}

				const baseFields = {
					title: title.trim(),
					content: buildSinglePhotoContent(
						mediaId,
						mediaUrl,
						caption,
						photos[ 0 ].alt
					),
					status: defaultStatus,
					format: 'image',
					tags: selectedTags,
					categories: selectedCategories,
					meta: { _quickpostr_post: '1' },
					...buildQuickpostrFields( geoData ),
					...( collectExtensions?.() ?? {} ),
					...( date ? { date } : {} ),
				};
				wpPost = await createPost( baseFields );

				onSuccess?.( wpPost, mediaUrl );
			}

			// Reset form.
			setPhotos( [] ); // useEffect cleanup revokes blob URLs
			if ( fileInputRef.current ) {
				fileInputRef.current.value = '';
			}
			setCaption( '' );
			onTitleChange?.( '' );
			setSelectedTags( [] );
			setSelectedCategories(
				config.settings?.defaultCategory
					? [ config.settings.defaultCategory ]
					: []
			);
			setFlash( true );
			setTimeout( () => setFlash( false ), 2500 );
		} catch ( err ) {
			setError(
				err.message ??
					__( 'Failed to publish. Please try again.', 'quickpostr' )
			);
		} finally {
			setSubmitting( false );
		}
	}

	// Mouse convenience only: the wrapper is not focusable, so the keyboard path
	// is the real buttons inside. Clicks on those must not also reach here, or
	// the file dialog would open twice.
	function handleDropzoneClick( e ) {
		if ( e.target.closest( 'button' ) ) {
			return;
		}
		fileInputRef.current?.click();
	}

	const dropzoneClass = [
		'qp-photo-dropzone',
		dragging ? 'qp-photo-dropzone--active' : '',
	]
		.filter( Boolean )
		.join( ' ' );

	const showDropzone = photos.length === 0;
	const showSinglePreview = photos.length === 1;
	const showStrip = photos.length >= 2;

	return (
		<div className="qp-photo-composer">
			{ showDropzone && (
				// eslint-disable-next-line jsx-a11y/no-static-element-interactions, jsx-a11y/click-events-have-key-events -- drop target with a mouse shortcut; the keyboard path is the buttons inside.
				<div
					className={ dropzoneClass }
					onDrop={ handleDrop }
					onDragOver={ handleDragOver }
					onDragLeave={ handleDragLeave }
					onClick={ handleDropzoneClick }
				>
					<svg
						className="qp-photo-dropzone__icon"
						aria-hidden="true"
						xmlns="http://www.w3.org/2000/svg"
						viewBox="0 0 24 24"
						fill="none"
						stroke="currentColor"
						strokeWidth="1.5"
					>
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
					</svg>
					<span className="qp-photo-dropzone__label">
						{ __( 'Drop photos here,', 'quickpostr' ) }{ ' ' }
						<button
							type="button"
							ref={ browseRef }
							className="qp-photo-dropzone__browse"
							onClick={ () => fileInputRef.current?.click() }
						>
							{ __( 'browse files', 'quickpostr' ) }
						</button>
						{ window.wp?.media && (
							<>
								{ __( ', or', 'quickpostr' ) }{ ' ' }
								<button
									type="button"
									className="qp-photo-dropzone__library"
									onClick={ openMediaLibrary }
								>
									{ __(
										'choose from library',
										'quickpostr'
									) }
								</button>
							</>
						) }
					</span>
					<input
						ref={ fileInputRef }
						type="file"
						accept="image/*"
						multiple
						className="qp-photo-dropzone__input"
						onChange={ handleInputChange }
						aria-hidden="true"
						tabIndex={ -1 }
					/>
				</div>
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
						<div
							key={ photo.preview }
							className={ [
								'qp-photo-strip__item',
								dragOverIndex === i
									? 'qp-photo-strip__item--drag-over'
									: '',
							]
								.filter( Boolean )
								.join( ' ' ) }
							onDragOver={ ( e ) => {
								e.preventDefault();
								setDragOverIndex( i );
							} }
							onDrop={ () => {
								if ( dragIndexRef.current !== null ) {
									movePhoto( dragIndexRef.current, i );
								}
								setDragOverIndex( null );
							} }
						>
							<div className="qp-photo-strip__media">
								{ /* The thumbnail is the drag handle, not the
								   whole item, so the alt input below stays
								   editable. */ }
								<img
									src={ photo.preview }
									alt=""
									className="qp-photo-strip__thumb"
									draggable={ ! submitting }
									onDragStart={ () => {
										dragIndexRef.current = i;
									} }
									onDragEnd={ () => {
										dragIndexRef.current = null;
										setDragOverIndex( null );
									} }
								/>
								{ i > 0 && (
									<button
										type="button"
										ref={ setMoveRef( i, 'prev' ) }
										className="qp-photo-strip__move qp-photo-strip__move--prev"
										onClick={ () => movePhoto( i, i - 1 ) }
										aria-label={ __(
											'Move photo left',
											'quickpostr'
										) }
										disabled={ submitting }
									>
										&#x2039;
									</button>
								) }
								{ i < photos.length - 1 && (
									<button
										type="button"
										ref={ setMoveRef( i, 'next' ) }
										className="qp-photo-strip__move qp-photo-strip__move--next"
										onClick={ () => movePhoto( i, i + 1 ) }
										aria-label={ __(
											'Move photo right',
											'quickpostr'
										) }
										disabled={ submitting }
									>
										&#x203a;
									</button>
								) }
							</div>
							<input
								type="text"
								className="qp-photo-alt__input qp-photo-alt__input--strip"
								value={ photo.alt ?? '' }
								onChange={ ( e ) =>
									setAlt( i, e.target.value )
								}
								placeholder={ __( 'Alt text', 'quickpostr' ) }
								aria-label={ sprintf(
									/* translators: %d: 1-based position of the photo in the gallery */
									__( 'Alt text for photo %d', 'quickpostr' ),
									i + 1
								) }
								disabled={ submitting }
							/>
						</div>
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
				{ photos.length > 0 && (
					<TagInput
						selectedTags={ selectedTags }
						selectedCategories={ selectedCategories }
						onTagsChange={ setSelectedTags }
						onCategoriesChange={ setSelectedCategories }
					/>
				) }
				<button
					className="qp-composer-submit"
					onClick={ handleSubmit }
					disabled={ photos.length === 0 || submitting }
					aria-label={
						submitting
							? __( 'Publishing…', 'quickpostr' )
							: __( 'Submit', 'quickpostr' )
					}
					type="button"
				>
					{ ( () => {
						if ( submitting ) {
							return __( 'Publishing…', 'quickpostr' );
						}
						return defaultStatus === 'draft'
							? __( 'Save Draft', 'quickpostr' )
							: __( 'Post', 'quickpostr' );
					} )() }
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
