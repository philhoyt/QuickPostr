import { useState, useRef, useEffect } from '@wordpress/element';
import { __, sprintf } from '@wordpress/i18n';
import { titleDateString } from './postDate.js';
import { uploadVideo } from './videoUpload.js';
import MediaDropzone from './MediaDropzone.jsx';
import VideoUploadStatus from './VideoUploadStatus.jsx';
import TagInput from './TagInput.jsx';
import { generateTitle } from './useAutoTitle.js';
import useComposerSubmission from './hooks/useComposerSubmission.js';
import { config, MAX_UPLOAD_BYTES } from './config.js';

// VideoMuxr routes new uploads straight to Mux (no PHP upload-size limit) and
// renders them via the videomuxr/video block. Active only for fresh files —
// videos picked from the media library stay on the existing WP attachment path.
const videoMuxr = config.videoMuxr ?? null;

/**
 * Video post composer.
 *
 * Flow: pick/drop video (or choose from library) → optional caption → upload media → create post.
 *
 * Props:
 *   onSuccess (wpPost) => void
 * @param {Object}                                                            root0
 * @param {(post: Object) => void}                                            root0.onSuccess
 * @param {string}                                                            root0.postDate
 * @param {string}                                                            root0.title
 * @param {(title: string) => void}                                           root0.onTitleChange
 * @param {(state: {autoTitle: string, text: string, busy: boolean}) => void} root0.onStateChange
 * @param {() => Object}                                                      root0.collectExtensions
 */
export default function VideoComposer( {
	onSuccess,
	postDate,
	title,
	onTitleChange,
	onStateChange,
	collectExtensions,
} ) {
	const [ file, setFile ] = useState( null );
	const [ preview, setPreview ] = useState( null );
	const [ libraryMediaItem, setLibraryMediaItem ] = useState( null );
	const [ caption, setCaption ] = useState( '' );
	// 'idle' | 'uploading' | 'processing' — only used on the VideoMuxr path.
	const [ phase, setPhase ] = useState( 'idle' );
	const [ uploadProgress, setUploadProgress ] = useState( 0 );

	const fileInputRef = useRef( null );
	const browseRef = useRef( null );
	// Set by clearFile(): the remove button unmounts with the preview, so focus
	// moves to the browse button once the dropzone is back.
	const focusBrowseRef = useRef( false );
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

	const hasMedia = !! ( file || preview || libraryMediaItem );

	useEffect( () => {
		if ( ! hasMedia && focusBrowseRef.current ) {
			focusBrowseRef.current = false;
			browseRef.current?.focus();
		}
	}, [ hasMedia ] );

	const autoTitle = generateTitle(
		'video',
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

	// Revoke the object URL on unmount to avoid memory leaks.
	useEffect( () => {
		return () => {
			if ( preview ) {
				URL.revokeObjectURL( preview );
			}
		};
	}, [ preview ] );

	function pickFile( f ) {
		if ( ! f ) {
			return;
		}

		if ( ! f.type.startsWith( 'video/' ) ) {
			setError( __( 'Please select a video file.', 'quickpostr' ) );
			return;
		}

		// Mux uploads go directly to Mux storage, bypassing the PHP upload limit.
		if ( ! videoMuxr?.active && f.size > MAX_UPLOAD_BYTES ) {
			const mb = Math.round( MAX_UPLOAD_BYTES / 1024 / 1024 );
			setError(
				sprintf(
					/* translators: %d: maximum file size in MB */
					__(
						'File too large — maximum size is %d MB.',
						'quickpostr'
					),
					mb
				)
			);
			return;
		}

		setError( null );
		setFile( f );
		setPreview( URL.createObjectURL( f ) );
	}

	function handleFiles( files ) {
		pickFile( files?.[ 0 ] ?? null );
	}

	function openMediaLibrary() {
		const frame = window.wp?.media( {
			title: __( 'Select Video', 'quickpostr' ),
			button: { text: __( 'Use this video', 'quickpostr' ) },
			multiple: false,
			library: { type: 'video' },
		} );

		if ( ! frame ) {
			return;
		}

		frame.on( 'select', () => {
			const attachment = frame
				.state()
				.get( 'selection' )
				.first()
				.toJSON();
			setError( null );
			setFile( null );
			if ( preview ) {
				URL.revokeObjectURL( preview );
			}
			setPreview( null );
			setLibraryMediaItem( {
				id: attachment.id,
				source_url: attachment.url,
			} );
			if ( fileInputRef.current ) {
				fileInputRef.current.value = '';
			}
		} );

		frame.open();
	}

	function clearFile() {
		if ( preview ) {
			URL.revokeObjectURL( preview );
		}
		focusBrowseRef.current = true;
		setFile( null );
		setPreview( null );
		setLibraryMediaItem( null );
		if ( fileInputRef.current ) {
			fileInputRef.current.value = '';
		}
	}

	function handleSubmit() {
		if ( ! file && ! libraryMediaItem ) {
			return;
		}
		if ( submitting ) {
			return;
		}

		return submit(
			async () => ( {
				...( await uploadVideo(
					{
						file,
						libraryMediaItem,
						caption,
						useMux: videoMuxr?.active && !! file,
					},
					{ onPhase: setPhase, onProgress: setUploadProgress }
				) ),
				format: 'video',
			} ),
			{
				onReset: () => {
					if ( preview ) {
						URL.revokeObjectURL( preview );
					}
					setFile( null );
					setPreview( null );
					setLibraryMediaItem( null );
					if ( fileInputRef.current ) {
						fileInputRef.current.value = '';
					}
					setCaption( '' );
				},
				onSettled: () => {
					setPhase( 'idle' );
					setUploadProgress( 0 );
				},
			}
		);
	}

	function submitButtonLabel() {
		if ( phase === 'uploading' ) {
			return __( 'Uploading…', 'quickpostr' );
		}
		if ( phase === 'processing' ) {
			return __( 'Processing…', 'quickpostr' );
		}
		if ( submitting ) {
			return __( 'Publishing…', 'quickpostr' );
		}
		return submitLabel;
	}

	return (
		<div className="qp-video-composer">
			{ ! hasMedia && (
				<MediaDropzone
					kind="video"
					label={ __( 'Drop a video here,', 'quickpostr' ) }
					icon={
						<>
							<rect
								x="2"
								y="6"
								width="15"
								height="12"
								rx="2"
								ry="2"
							/>
							<polyline points="22 8 17 12 22 16 22 8" />
						</>
					}
					accept="video/*"
					fileInputRef={ fileInputRef }
					browseRef={ browseRef }
					onSelectFiles={ handleFiles }
					onDropFiles={ handleFiles }
					onOpenLibrary={ openMediaLibrary }
				/>
			) }

			{ hasMedia && (
				<div className="qp-video-preview">
					<video
						src={ preview ?? libraryMediaItem?.source_url }
						className="qp-video-preview__video"
						controls
					/>
					<button
						type="button"
						className="qp-video-preview__remove"
						onClick={ clearFile }
						aria-label={ __( 'Remove video', 'quickpostr' ) }
						disabled={ submitting }
					>
						&#x2715;
					</button>
				</div>
			) }

			{ ( file || libraryMediaItem ) && (
				<textarea
					className="qp-video-caption"
					placeholder={ __(
						'Add a caption… (optional)',
						'quickpostr'
					) }
					value={ caption }
					onChange={ ( e ) => setCaption( e.target.value ) }
					disabled={ submitting }
					rows={ 3 }
					aria-label={ __( 'Video caption', 'quickpostr' ) }
				/>
			) }

			<VideoUploadStatus phase={ phase } progress={ uploadProgress } />

			{ error && (
				<p className="qp-composer-error" role="alert">
					{ error }
				</p>
			) }

			<footer className="qp-composer__actions">
				{ ( file || libraryMediaItem ) && (
					<TagInput { ...termProps } />
				) }
				<button
					className="qp-composer-submit"
					onClick={ handleSubmit }
					disabled={ ! file && ! libraryMediaItem }
					aria-disabled={ submitting }
					type="button"
				>
					{ submitButtonLabel() }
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
