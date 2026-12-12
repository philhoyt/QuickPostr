import { useState, useEffect } from '@wordpress/element';
import { __ } from '@wordpress/i18n';
import { fetchLinkPreview } from './api.js';
import { titleDateString } from './postDate.js';
import { generateTitle } from './useAutoTitle.js';
import { escapeAttr, escapeText, selfClosingBlock } from './blockMarkup.js';
import TagInput from './TagInput.jsx';
import useComposerSubmission from './hooks/useComposerSubmission.js';

const config = window.quickpostrConfig ?? {};

/**
 * Serialize a Better Bookmarks link-card block.
 * Produces a self-closing dynamic block comment that render.php handles. The
 * attributes carry a third-party page's Open Graph text, so they go through
 * the comment-safe serializer.
 *
 * @param {Object} attrs — {url, title, description, image, domain}
 * @return {string} Serialized block comment string.
 */
export function serializeLinkCard( attrs ) {
	return selfClosingBlock( 'better-bookmarks/link-card', attrs );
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
 * @param {Object}                                                            root0
 * @param {(post: Object) => void}                                            root0.onSuccess
 * @param {string}                                                            root0.postDate
 * @param {string}                                                            root0.title
 * @param {(title: string) => void}                                           root0.onTitleChange
 * @param {(state: {autoTitle: string, text: string, busy: boolean}) => void} root0.onStateChange
 * @param {() => Object}                                                      root0.collectExtensions
 */
export default function LinkComposer( {
	onSuccess,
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
	const { submit, submitting, error, flash, submitLabel, termProps } =
		useComposerSubmission( {
			onSuccess,
			postDate,
			title,
			onTitleChange,
			collectExtensions,
		} );

	const bbAvailable = config.betterBookmarks ?? false;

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

	function handleSubmit() {
		const trimmed = url.trim();
		if ( ! trimmed || submitting ) {
			return;
		}

		return submit(
			() => {
				let content;
				if ( bbAvailable && preview ) {
					content = serializeLinkCard( preview );
				} else {
					// A paragraph block, not raw HTML, so the post is block-native
					// like the link-card path.
					const label = escapeText( preview?.title || trimmed );
					content =
						'<!-- wp:paragraph -->\n' +
						`<p><a href="${ escapeAttr(
							trimmed
						) }">${ label }</a></p>\n` +
						'<!-- /wp:paragraph -->';
				}
				return { content, format: 'link' };
			},
			{
				onReset: () => {
					setUrl( '' );
					setPreview( null );
				},
			}
		);
	}

	const canSubmit = url.trim() && ! submitting;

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
				<TagInput { ...termProps } />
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
