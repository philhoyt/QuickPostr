/**
 * One photo in the gallery strip: a draggable thumbnail, move left/right
 * buttons, and its alt text field.
 */
import { __, sprintf } from '@wordpress/i18n';

/**
 * @param {Object}                                                            props
 * @param {{preview: string, alt?: string}}                                   props.photo
 * @param {number}                                                            props.index       Position in the strip.
 * @param {number}                                                            props.count       Number of photos in the strip.
 * @param {boolean}                                                           props.isDragOver  A dragged thumbnail is over this item.
 * @param {boolean}                                                           props.disabled    A submit is in flight.
 * @param {() => void}                                                        props.onDragOver  A thumbnail is dragged over this item.
 * @param {() => void}                                                        props.onDrop      A thumbnail is dropped on this item.
 * @param {() => void}                                                        props.onDragStart This thumbnail starts being dragged.
 * @param {() => void}                                                        props.onDragEnd   This thumbnail's drag ends.
 * @param {(fromIndex: number, toIndex: number) => void}                      props.onMove      Moves a photo.
 * @param {(index: number, dir: 'prev'|'next') => (el: ?HTMLElement) => void} props.setMoveRef  Ref callback for a move button.
 * @param {(alt: string) => void}                                             props.onAltChange This photo's alt text changed.
 */
export default function PhotoStripItem( {
	photo,
	index,
	count,
	isDragOver,
	disabled,
	onDragOver,
	onDrop,
	onDragStart,
	onDragEnd,
	onMove,
	setMoveRef,
	onAltChange,
} ) {
	return (
		<div
			className={
				isDragOver
					? 'qp-photo-strip__item qp-photo-strip__item--drag-over'
					: 'qp-photo-strip__item'
			}
			onDragOver={ ( e ) => {
				e.preventDefault();
				onDragOver();
			} }
			onDrop={ onDrop }
		>
			<div className="qp-photo-strip__media">
				{ /* The thumbnail is the drag handle, not the whole item, so
				   the alt input below stays editable. */ }
				<img
					src={ photo.preview }
					alt=""
					className="qp-photo-strip__thumb"
					draggable={ ! disabled }
					onDragStart={ onDragStart }
					onDragEnd={ onDragEnd }
				/>
				{ index > 0 && (
					<button
						type="button"
						ref={ setMoveRef( index, 'prev' ) }
						className="qp-photo-strip__move qp-photo-strip__move--prev"
						onClick={ () => onMove( index, index - 1 ) }
						aria-label={ __( 'Move photo left', 'quickpostr' ) }
						disabled={ disabled }
					>
						&#x2039;
					</button>
				) }
				{ index < count - 1 && (
					<button
						type="button"
						ref={ setMoveRef( index, 'next' ) }
						className="qp-photo-strip__move qp-photo-strip__move--next"
						onClick={ () => onMove( index, index + 1 ) }
						aria-label={ __( 'Move photo right', 'quickpostr' ) }
						disabled={ disabled }
					>
						&#x203a;
					</button>
				) }
			</div>
			<input
				type="text"
				className="qp-photo-alt__input qp-photo-alt__input--strip"
				value={ photo.alt ?? '' }
				onChange={ ( e ) => onAltChange( e.target.value ) }
				placeholder={ __( 'Alt text', 'quickpostr' ) }
				aria-label={ sprintf(
					/* translators: %d: 1-based position of the photo in the gallery */
					__( 'Alt text for photo %d', 'quickpostr' ),
					index + 1
				) }
				disabled={ disabled }
			/>
		</div>
	);
}
