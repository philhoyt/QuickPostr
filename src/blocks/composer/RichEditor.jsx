/**
 * The status composer's contenteditable editor and its formatting toolbar.
 */
import { useState, useEffect } from '@wordpress/element';
import { __ } from '@wordpress/i18n';
import { create, toHTMLString } from '@wordpress/rich-text';
import { isBlankEditorHtml } from './statusContent.js';

/** Element tag names that make text bold or italic. */
const BOLD_TAGS = new Set( [ 'B', 'STRONG' ] );
const ITALIC_TAGS = new Set( [ 'I', 'EM' ] );

/**
 * Minimal rich-text toolbar button.
 *
 * The command runs from onClick so it fires for keyboard activation too;
 * onMouseDown only prevents the contenteditable from blurring (and losing its
 * selection) before the click lands.
 * @param {Object}                      root0
 * @param {string}                      root0.label
 * @param {(event: MouseEvent) => void} root0.onClick
 * @param {boolean|undefined}           root0.pressed
 * @param {import('react').ReactNode}   root0.children
 */
function ToolbarButton( { label, onClick, pressed, children } ) {
	return (
		<button
			type="button"
			className="qp-rich-editor__toolbar-btn"
			aria-label={ label }
			aria-pressed={ pressed }
			onMouseDown={ ( e ) => e.preventDefault() }
			onClick={ onClick }
		>
			{ children }
		</button>
	);
}

/**
 * Read the bold/italic state at the selection by walking up from the anchor
 * node to the editor root and looking for the formatting elements.
 *
 * document.queryCommandState() is not used: Chromium derives "bold" from the
 * computed font-weight, so a theme or plugin stylesheet that renders
 * <b>/<strong> below 700 makes it report false for text that is in fact bold
 * (the E2E suite caught exactly that on the default theme).
 *
 * @param {HTMLElement|null} root The contenteditable element.
 * @return {{bold: boolean, italic: boolean}} Current format state.
 */
function readFormatState( root ) {
	const off = { bold: false, italic: false };
	const selection = root?.ownerDocument.getSelection();
	const anchor = selection?.anchorNode;

	if ( ! root || ! anchor || ! root.contains( anchor ) ) {
		return off;
	}

	const state = { ...off };
	let el = anchor.nodeType === Node.TEXT_NODE ? anchor.parentElement : anchor;

	while ( el && el !== root ) {
		if ( BOLD_TAGS.has( el.tagName ) ) {
			state.bold = true;
		}
		if ( ITALIC_TAGS.has( el.tagName ) ) {
			state.italic = true;
		}
		el = el.parentElement;
	}

	return state;
}

/**
 * Lightweight contenteditable rich text editor.
 * Uses `@wordpress/rich-text` for HTML normalization on read.
 * Uses document.execCommand for format toggling (broad browser support).
 *
 * Props:
 *   value       {string} — the current HTML, as last passed to onChange or set
 *                          by the parent (draft resume, reset after submit)
 *   placeholder {string}
 *   disabled    {boolean}
 *   editorRef   {React.RefObject} — forwarded ref to the contenteditable div
 *   onChange    (html: string) => void
 * @param {Object}                 root0
 * @param {string}                 root0.value
 * @param {string}                 root0.placeholder
 * @param {boolean}                root0.disabled
 * @param {React.RefObject}        root0.editorRef
 * @param {(html: string) => void} root0.onChange
 */
export default function RichEditor( {
	value,
	placeholder,
	disabled,
	editorRef,
	onChange,
} ) {
	// Read from value, not from input events: the parent also writes the
	// editor directly (draft resume, reset after submit), which fires none.
	const isEmpty = isBlankEditorHtml( value );
	// Drives aria-pressed on the Bold / Italic buttons.
	const [ formats, setFormats ] = useState( { bold: false, italic: false } );

	// Track the selection so the toolbar reflects the formatting at the caret.
	// Only reads when the selection is inside this editor.
	useEffect( () => {
		function handleSelectionChange() {
			const el = editorRef.current;
			const selection = document.getSelection();
			if ( ! el || ! selection?.anchorNode ) {
				return;
			}
			if ( ! el.contains( selection.anchorNode ) ) {
				return;
			}
			setFormats( readFormatState( el ) );
		}
		document.addEventListener( 'selectionchange', handleSelectionChange );
		return () =>
			document.removeEventListener(
				'selectionchange',
				handleSelectionChange
			);
	}, [ editorRef ] );

	function handleInput() {
		const el = editorRef.current;
		if ( ! el ) {
			return;
		}
		const empty = el.innerText.trim() === '';
		setFormats( readFormatState( el ) );
		const rawHtml = empty ? '' : el.innerHTML;
		const richValue = create( { html: rawHtml } );
		onChange( toHTMLString( { value: richValue } ) );
	}

	function handleKeyDown( e ) {
		// Prevent Enter from creating <div> wrappers in some browsers.
		if ( e.key === 'Enter' && ! e.shiftKey ) {
			e.preventDefault();
			document.execCommand( 'insertLineBreak' );
		}
	}

	function execFormat( command ) {
		editorRef.current?.focus();
		document.execCommand( command, false );
		handleInput();
	}

	function handleLink() {
		// eslint-disable-next-line no-alert
		const url = window.prompt( __( 'Enter URL:', 'quickpostr' ) );
		if ( url ) {
			editorRef.current?.focus();
			document.execCommand( 'createLink', false, url );
			handleInput();
		}
	}

	return (
		<div className="qp-rich-editor">
			<div
				className="qp-rich-editor__toolbar"
				role="group"
				aria-label={ __( 'Formatting', 'quickpostr' ) }
			>
				<ToolbarButton
					label={ __( 'Bold', 'quickpostr' ) }
					pressed={ formats.bold }
					onClick={ () => execFormat( 'bold' ) }
				>
					<strong>B</strong>
				</ToolbarButton>
				<ToolbarButton
					label={ __( 'Italic', 'quickpostr' ) }
					pressed={ formats.italic }
					onClick={ () => execFormat( 'italic' ) }
				>
					<em>I</em>
				</ToolbarButton>
				<ToolbarButton
					label={ __( 'Link', 'quickpostr' ) }
					onClick={ handleLink }
				>
					&#128279;
				</ToolbarButton>
			</div>

			<div
				ref={ editorRef }
				contentEditable={ ! disabled }
				suppressContentEditableWarning
				onInput={ handleInput }
				onKeyDown={ handleKeyDown }
				className="qp-rich-editor__content"
				data-placeholder={ isEmpty ? placeholder : undefined }
				role="textbox"
				tabIndex={ 0 }
				aria-multiline="true"
				aria-label={ __( 'Post content', 'quickpostr' ) }
				aria-placeholder={ placeholder }
			/>
		</div>
	);
}
