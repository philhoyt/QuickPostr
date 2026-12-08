import { useState, useCallback, useEffect } from '@wordpress/element';
import { __ } from '@wordpress/i18n';
import { createPost, fetchLinkPreview, buildQuickpostrFields } from './api.js';
import { toRestDate, titleDateString } from './postDate.js';
import { generateTitle } from './useAutoTitle.js';
import { escapeAttr } from './photoContent.js';
import TagInput from './TagInput.jsx';

const config = window.quickpostrConfig ?? {};

/**
 * Serialize a Better Bookmarks link-card block.
 * Produces a self-closing dynamic block comment that render.php handles.
 *
 * @param {Object} attrs — {url, title, description, image, domain}
 * @return {string} Serialized block comment string.
 */
function serializeLinkCard( attrs ) {
	return (
		'<!-- wp:better-bookmarks/link-card ' +
		JSON.stringify( attrs ) +
		' /-->'
	);
}

/**
 * Link / bookmark composer.
 *
 * If Better Bookmarks is installed, fetches OG preview data and serializes a
 * better-bookmarks/link-card block as post content. Falls back to a plain
 * <a> paragraph if Better Bookmarks is unavailable or preview fetch fails.
 *
 * Props:
 *   onSuccess (wpPost) => void
 *   geoData   {object} — location data from the composer root
 * @param {Object}                                                            root0
 * @param {(post: Object) => void}                                            root0.onSuccess
 * @param {Object}                                                            root0.geoData
 * @param {string}                                                            root0.postDate
 * @param {string}                                                            root0.title
 * @param {(title: string) => void}                                           root0.onTitleChange
 * @param {(state: {autoTitle: string, text: string, busy: boolean}) => void} root0.onStateChange
 * @param {() => Object}                                                      root0.collectExtensions
 */
export default function LinkComposer( {
	onSuccess,
	geoData,
	postDate,
	title,
	onTitleChange,
	onStateChange,
	collectExtensions,
} ) {
	const [ url, setUrl ] = useState( '' );
	const [ preview, setPreview ] = useState( null );
	const [ fetching, setFetching ] = useState( false );
	const [ fetchError, setFetchError ] = useState( null );
	const [ submitting, setSubmitting ] = useState( false );
	const [ error, setError ] = useState( null );
	const [ flash, setFlash ] = useState( false );
	const [ selectedTags, setSelectedTags ] = useState( [] );
	const [ selectedCategories, setSelectedCategories ] = useState(
		config.settings?.defaultCategory
			? [ config.settings.defaultCategory ]
			: []
	);

	const bbAvailable = config.betterBookmarks ?? false;
	const defaultStatus = config.settings?.defaultStatus ?? 'publish';

	const autoTitle = generateTitle(
		'link',
		'',
		preview?.title ?? '',
		titleDateString( postDate )
	);

	// Keep the meta bar's title chip showing what PHP would generate, give
	// companion extensions the current text, and let both disable themselves
	// while a submit is in flight.
	useEffect( () => {
		onStateChange?.( { autoTitle, text: url, busy: submitting } );
	}, [ autoTitle, url, submitting, onStateChange ] );

	async function handleFetch() {
		const trimmed = url.trim();
		if ( ! trimmed || fetching ) {
			return;
		}
		setFetching( true );
		setFetchError( null );
		setPreview( null );
		try {
			const data = await fetchLinkPreview( trimmed );
			setPreview( data );
		} catch {
			setFetchError(
				__(
					'Could not fetch preview. Check the URL and try again.',
					'quickpostr'
				)
			);
		} finally {
			setFetching( false );
		}
	}

	function handleUrlKeyDown( e ) {
		if ( e.key === 'Enter' ) {
			e.preventDefault();
			if ( bbAvailable ) {
				handleFetch();
			}
		}
	}

	function handleUrlChange( e ) {
		setUrl( e.target.value );
		setPreview( null );
		setFetchError( null );
	}

	const handleSubmit = useCallback( async () => {
		const trimmed = url.trim();
		if ( ! trimmed || submitting ) {
			return;
		}

		setSubmitting( true );
		setError( null );

		try {
			const date = toRestDate( postDate );
			let content;
			if ( bbAvailable && preview ) {
				content = serializeLinkCard( preview );
			} else {
				// A paragraph block, not raw HTML, so the post is block-native
				// like the link-card path. escapeAttr() covers text too.
				const label = escapeAttr( preview?.title || trimmed );
				content =
					'<!-- wp:paragraph -->\n' +
					`<p><a href="${ escapeAttr(
						trimmed
					) }">${ label }</a></p>\n` +
					'<!-- /wp:paragraph -->';
			}

			const fields = {
				content,
				format: 'link',
				tags: selectedTags,
				categories: selectedCategories,
			};

			const baseFields = {
				...fields,
				title: title.trim(),
				status: defaultStatus,
				meta: { _quickpostr_post: '1' },
				...buildQuickpostrFields( geoData ),
				...( collectExtensions?.() ?? {} ),
				...( date ? { date } : {} ),
			};
			const wpPost = await createPost( baseFields );

			onSuccess?.( wpPost );

			setUrl( '' );
			setPreview( null );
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
	}, [
		url,
		preview,
		selectedTags,
		selectedCategories,
		submitting,
		defaultStatus,
		onSuccess,
		collectExtensions,
		bbAvailable,
		geoData,
		postDate,
		title,
		onTitleChange,
	] );

	const canSubmit = url.trim() && ! submitting;
	const submitLabel =
		defaultStatus === 'draft'
			? __( 'Save Draft', 'quickpostr' )
			: __( 'Post', 'quickpostr' );

	return (
		<div className="qp-link-composer">
			<div className="qp-link-composer__url-row">
				<input
					type="url"
					className="qp-link-composer__url-input"
					placeholder={
						bbAvailable
							? __( 'Paste a URL and press Enter…', 'quickpostr' )
							: __( 'Paste a URL…', 'quickpostr' )
					}
					value={ url }
					onChange={ handleUrlChange }
					onKeyDown={ handleUrlKeyDown }
					disabled={ submitting }
					aria-label={ __( 'URL', 'quickpostr' ) }
				/>
				{ bbAvailable && (
					<button
						type="button"
						className="qp-link-composer__fetch-btn"
						onClick={ handleFetch }
						disabled={ ! url.trim() || fetching }
						aria-busy={ fetching }
						aria-label={
							fetching
								? __( 'Fetching preview…', 'quickpostr' )
								: undefined
						}
					>
						{ __( 'Preview', 'quickpostr' ) }
					</button>
				) }
			</div>

			{ fetchError && (
				<p className="qp-composer-error" role="alert">
					{ fetchError }
				</p>
			) }

			{ preview && (
				<div className="qp-link-composer__preview">
					{ preview.image && (
						<div className="qp-link-composer__preview-image">
							<img src={ preview.image } alt="" loading="lazy" />
						</div>
					) }
					<div className="qp-link-composer__preview-body">
						{ preview.domain && (
							<span className="qp-link-composer__preview-domain">
								{ preview.domain }
							</span>
						) }
						{ preview.title && (
							<strong className="qp-link-composer__preview-title">
								{ preview.title }
							</strong>
						) }
						{ preview.description && (
							<p className="qp-link-composer__preview-description">
								{ preview.description }
							</p>
						) }
					</div>
				</div>
			) }

			{ error && (
				<p className="qp-composer-error" role="alert">
					{ error }
				</p>
			) }

			<footer className="qp-composer__actions">
				<TagInput
					selectedTags={ selectedTags }
					selectedCategories={ selectedCategories }
					onTagsChange={ setSelectedTags }
					onCategoriesChange={ setSelectedCategories }
				/>
				<button
					className="qp-composer-submit"
					type="button"
					onClick={ handleSubmit }
					disabled={ ! canSubmit }
				>
					{ submitting ? __( 'Saving…', 'quickpostr' ) : submitLabel }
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
