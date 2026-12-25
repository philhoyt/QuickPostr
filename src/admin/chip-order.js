/**
 * Chip Order setting: move a row up or down.
 *
 * The form saves the rows in document order, so moving the element is the
 * whole job. Focus follows the row, and the move is announced, so the control
 * works from the keyboard and with a screen reader.
 */
import { speak } from '@wordpress/a11y';
import { __, sprintf } from '@wordpress/i18n';

/**
 * Move a row one place within its list.
 *
 * @param {HTMLElement} row       The list item to move.
 * @param {string}      direction 'up' or 'down'.
 * @return {boolean} Whether the row moved.
 */
export function moveRow( row, direction ) {
	const sibling =
		direction === 'up'
			? row.previousElementSibling
			: row.nextElementSibling;
	if ( ! sibling ) {
		return false;
	}
	if ( direction === 'up' ) {
		sibling.before( row );
	} else {
		sibling.after( row );
	}
	return true;
}

function handleClick( event ) {
	const button = event.target.closest( 'button[data-move]' );
	const row = button?.closest( 'li' );
	if ( ! row || ! moveRow( row, button.dataset.move ) ) {
		return;
	}

	button.focus();
	const position = Array.from( row.parentElement.children ).indexOf( row );
	speak(
		sprintf(
			/* translators: 1: position in the list, 2: number of chips. */
			__( 'Moved to position %1$d of %2$d.', 'quickpostr' ),
			position + 1,
			row.parentElement.children.length
		)
	);
}

document
	.querySelectorAll( '.quickpostr-chip-order' )
	.forEach( ( list ) => list.addEventListener( 'click', handleClick ) );
