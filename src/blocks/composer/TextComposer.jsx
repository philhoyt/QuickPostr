import { useState, useRef, useEffect } from '@wordpress/element';
import { __ } from '@wordpress/i18n';
import { generateTitle } from './useAutoTitle.js';
import { titleDateString } from './postDate.js';
import { buildStatusContent } from './statusContent.js';
import RichEditor from './RichEditor.jsx';
import TagInput from './TagInput.jsx';
import useComposerSubmission from './hooks/useComposerSubmission.js';
import useStatusDraft from './hooks/useStatusDraft.js';
import { config } from './config.js';

/**
 * Status / text post composer.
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
 * @param {boolean}                                                           root0.canPostWithoutText
 */
export default function TextComposer( {
	onSuccess,
	postDate,
	title,
	onTitleChange,
	onStateChange,
	collectExtensions,
	canPostWithoutText = false,
} ) {
	const editorRef = useRef( null );

	const [ html, setHtml ] = useState( '' );
	const draft = useStatusDraft( editorRef, setHtml );

	const { submit, submitting, error, flash, submitLabel, termProps } =
		useComposerSubmission( {
			onSuccess,
			postDate,
			title,
			onTitleChange,
			collectExtensions,
		} );

	const placeholder =
		config.blockAttrs?.placeholderText ?? "What's on your mind?";

	// Plain-text content for title preview and character count.
	const plainText = editorRef.current?.innerText?.trim() ?? '';
	const autoTitle = generateTitle(
		'text',
		plainText,
		'',
		titleDateString( postDate )
	);

	// Keep the meta bar's title chip showing what PHP would generate, give
	// companion extensions the current text, and let both disable themselves
	// while a submit is in flight.
	useEffect( () => {
		onStateChange?.( { autoTitle, text: plainText, busy: submitting } );
	}, [ autoTitle, plainText, submitting, onStateChange ] );

	function handleHtmlChange( newHtml ) {
		setHtml( newHtml );
		draft.scheduleSave( newHtml );
	}

	function handleSubmit() {
		const plain = editorRef.current?.innerText?.trim() ?? '';
		if ( ( ! plain && ! canPostWithoutText ) || submitting ) {
			return;
		}

		// The guard above reads the live DOM, so the payload must too. Falling
		// back to state alone risks passing the guard on visible text while
		// posting empty content, which WordPress rejects with "Content, title,
		// and excerpt are empty." Empty content is only sent on purpose, with
		// a standalone extension's value, which the server lets through.
		const content = buildStatusContent(
			html || editorRef.current?.innerHTML || ''
		);

		return submit( () => ( { content, format: 'status' } ), {
			draftId: draft.id,
			onReset: () => {
				draft.forget();
				if ( editorRef.current ) {
					editorRef.current.innerHTML = '';
				}
				setHtml( '' );
			},
		} );
	}

	function handleKeyDown( e ) {
		if ( ( e.ctrlKey || e.metaKey ) && e.key === 'Enter' ) {
			handleSubmit();
		}
	}

	const hasContent =
		canPostWithoutText ||
		( editorRef.current?.innerText?.trim() ?? '' ).length > 0;

	return (
		// eslint-disable-next-line jsx-a11y/no-static-element-interactions
		<div className="qp-text-composer" onKeyDown={ handleKeyDown }>
			{ draft.showBanner && (
				<div className="qp-draft-banner" role="status">
					<span>
						{ __( 'Resume your saved draft?', 'quickpostr' ) }
					</span>
					<div className="qp-draft-banner__actions">
						<button
							type="button"
							className="qp-draft-banner__resume"
							onClick={ draft.resume }
						>
							{ __( 'Resume', 'quickpostr' ) }
						</button>
						<button
							type="button"
							className="qp-draft-banner__discard"
							onClick={ draft.discard }
						>
							{ __( 'Discard', 'quickpostr' ) }
						</button>
					</div>
				</div>
			) }

			<RichEditor
				value={ html }
				placeholder={ placeholder }
				disabled={ submitting }
				editorRef={ editorRef }
				onChange={ handleHtmlChange }
			/>

			{ error && (
				<p className="qp-composer-error" role="alert">
					{ error }
				</p>
			) }

			<footer className="qp-composer__actions">
				<TagInput { ...termProps } />
				{ /* Grouped so the count never wraps away from the button. */ }
				<div className="qp-composer__actions-end">
					<span className="qp-text-composer__char-count">
						{ editorRef.current?.innerText?.length ?? 0 }
					</span>
					<button
						className="qp-composer-submit"
						onClick={ handleSubmit }
						disabled={ ! hasContent }
						aria-disabled={ submitting }
						aria-label={
							submitting
								? __( 'Publishing…', 'quickpostr' )
								: submitLabel
						}
						type="button"
					>
						{ submitting
							? __( 'Publishing…', 'quickpostr' )
							: submitLabel }
					</button>
				</div>
			</footer>

			{ flash && (
				<div className="qp-composer-flash" role="status">
					{ __( 'Posted!', 'quickpostr' ) }
				</div>
			) }
		</div>
	);
}
