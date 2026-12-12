/**
 * The empty-state drop target shared by the photo and video composers: drop
 * files on it, click it, browse for files, or open the media library.
 */
import { useState } from '@wordpress/element';
import { __ } from '@wordpress/i18n';

/**
 * @param {Object}                       props
 * @param {'photo'|'video'}              props.kind          Picks the BEM block, e.g. `qp-photo-dropzone`.
 * @param {string}                       props.label         Lead-in text before the browse button.
 * @param {import('react').ReactNode}    props.icon          SVG shapes for the 24×24 icon.
 * @param {string}                       props.accept        File input accept attribute.
 * @param {boolean}                      [props.multiple]    Allow picking several files.
 * @param {{current: HTMLInputElement}}  props.fileInputRef  The hidden file input, which the composer clears.
 * @param {{current: HTMLButtonElement}} props.browseRef     The browse button, which the composer focuses.
 * @param {(files: FileList) => void}    props.onSelectFiles Files picked in the file dialog.
 * @param {(files: FileList) => void}    props.onDropFiles   Files dropped on the zone.
 * @param {() => void}                   props.onOpenLibrary Opens the media library.
 */
export default function MediaDropzone( {
	kind,
	label,
	icon,
	accept,
	multiple = false,
	fileInputRef,
	browseRef,
	onSelectFiles,
	onDropFiles,
	onOpenLibrary,
} ) {
	const [ dragging, setDragging ] = useState( false );
	const block = `qp-${ kind }-dropzone`;

	function handleDrop( e ) {
		e.preventDefault();
		setDragging( false );
		onDropFiles( e.dataTransfer.files );
	}

	function handleDragOver( e ) {
		e.preventDefault();
		setDragging( true );
	}

	function handleDragLeave() {
		setDragging( false );
	}

	// Mouse convenience only: the wrapper is not focusable, so the keyboard path
	// is the real buttons inside. Clicks on those must not also reach here, or
	// the file dialog would open twice.
	function handleClick( e ) {
		if ( e.target.closest( 'button' ) ) {
			return;
		}
		fileInputRef.current?.click();
	}

	return (
		// eslint-disable-next-line jsx-a11y/no-static-element-interactions, jsx-a11y/click-events-have-key-events -- drop target with a mouse shortcut; the keyboard path is the buttons inside.
		<div
			className={ dragging ? `${ block } ${ block }--active` : block }
			onDrop={ handleDrop }
			onDragOver={ handleDragOver }
			onDragLeave={ handleDragLeave }
			onClick={ handleClick }
		>
			<svg
				className={ `${ block }__icon` }
				aria-hidden="true"
				xmlns="http://www.w3.org/2000/svg"
				viewBox="0 0 24 24"
				fill="none"
				stroke="currentColor"
				strokeWidth="1.5"
			>
				{ icon }
			</svg>
			<span className={ `${ block }__label` }>
				{ label }{ ' ' }
				<button
					type="button"
					ref={ browseRef }
					className={ `${ block }__browse` }
					onClick={ () => fileInputRef.current?.click() }
				>
					{ __( 'browse files', 'quickpostr' ) }
				</button>
				{ window.wp?.media && (
					<>
						{ __( ', or', 'quickpostr' ) }{ ' ' }
						<button
							type="button"
							className={ `${ block }__library` }
							onClick={ onOpenLibrary }
						>
							{ __( 'choose from library', 'quickpostr' ) }
						</button>
					</>
				) }
			</span>
			<input
				ref={ fileInputRef }
				type="file"
				accept={ accept }
				multiple={ multiple }
				className={ `${ block }__input` }
				onChange={ ( e ) => onSelectFiles( e.target.files ) }
				aria-hidden="true"
				tabIndex={ -1 }
			/>
		</div>
	);
}
