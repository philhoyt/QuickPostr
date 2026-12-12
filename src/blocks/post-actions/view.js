import { __ } from '@wordpress/i18n';
import { speak } from '@wordpress/a11y';

/**
 * Post Actions block — front-end view script.
 *
 * Manages the kebab menu toggle and the Delete action (inline confirmation +
 * REST DELETE + card fade). Edit is a server-rendered link to the WordPress
 * editor and needs no JS.
 */
( function () {
	const cfg = window.quickpostrPostActions ?? {};

	function init() {
		document
			.querySelectorAll( '.qp-post-actions' )
			.forEach( initPostActions );
	}

	function initPostActions( wrapper ) {
		const postId = parseInt( wrapper.dataset.postId, 10 );
		const toggle = wrapper.querySelector( '.qp-post-actions__toggle' );
		const menu = wrapper.querySelector( '.qp-post-actions__menu' );

		if ( ! postId || ! toggle || ! menu ) {
			return;
		}

		// The two halves call into each other: closing the menu resets the
		// delete confirmation, and a successful delete closes the menu.
		let closeMenu = () => {};
		const resetDelete = initDeleteAction( {
			wrapper,
			postId,
			toggle,
			menu,
			closeMenu: () => closeMenu(),
		} );
		closeMenu = initMenuToggle( wrapper, toggle, menu, resetDelete );
	}

	/**
	 * Wire up the kebab toggle as a disclosure.
	 *
	 * @param {HTMLElement} wrapper The block wrapper.
	 * @param {HTMLElement} toggle  The kebab button.
	 * @param {HTMLElement} menu    The menu it discloses.
	 * @param {() => void}  onClose Runs as the menu closes.
	 * @return {() => void} Closes the menu.
	 */
	function initMenuToggle( wrapper, toggle, menu, onClose ) {
		function firstFocusableItem() {
			const items = menu.querySelectorAll( 'a[href], button' );
			for ( let i = 0; i < items.length; i++ ) {
				const item = items[ i ];
				if ( ! item.disabled && ! item.closest( '[hidden]' ) ) {
					return item;
				}
			}
			return null;
		}

		function openMenu() {
			menu.hidden = false;
			toggle.setAttribute( 'aria-expanded', 'true' );
			document.addEventListener( 'click', onOutsideClick );
			document.addEventListener( 'keydown', onEscape );
			const first = firstFocusableItem();
			if ( first ) {
				first.focus();
			}
		}

		function closeMenu() {
			menu.hidden = true;
			toggle.setAttribute( 'aria-expanded', 'false' );
			onClose();
			document.removeEventListener( 'click', onOutsideClick );
			document.removeEventListener( 'keydown', onEscape );
		}

		toggle.addEventListener( 'click', function ( e ) {
			e.stopPropagation();
			if ( menu.hidden ) {
				openMenu();
			} else {
				closeMenu();
			}
		} );

		function onOutsideClick( e ) {
			if ( ! wrapper.contains( e.target ) ) {
				closeMenu();
			}
		}

		function onEscape( e ) {
			if ( e.key === 'Escape' ) {
				closeMenu();
				toggle.focus();
			}
		}

		return closeMenu;
	}

	/**
	 * Wire up the Delete item: inline confirmation, then REST DELETE.
	 *
	 * @param {Object}      args
	 * @param {HTMLElement} args.wrapper   The block wrapper.
	 * @param {number}      args.postId    The post to delete.
	 * @param {HTMLElement} args.toggle    The kebab button.
	 * @param {HTMLElement} args.menu      The menu holding the Delete item.
	 * @param {() => void}  args.closeMenu Closes the menu.
	 * @return {() => void} Resets the confirmation and clears any error.
	 */
	function initDeleteAction( { wrapper, postId, toggle, menu, closeMenu } ) {
		const deleteBtn = wrapper.querySelector(
			'.qp-post-actions__item--delete'
		);
		const confirmPanel = wrapper.querySelector(
			'.qp-post-actions__confirm'
		);
		const confirmYes = wrapper.querySelector(
			'.qp-post-actions__confirm-yes'
		);
		const confirmNo = wrapper.querySelector(
			'.qp-post-actions__confirm-no'
		);
		const errorEl = wrapper.querySelector( '.qp-post-actions__error' );

		function clearDeleteError() {
			if ( errorEl ) {
				errorEl.hidden = true;
				errorEl.textContent = '';
			}
		}

		function showDeleteError() {
			if ( errorEl ) {
				errorEl.textContent = __(
					'Could not delete the post.',
					'quickpostr'
				);
				errorEl.hidden = false;
			}
		}

		function resetDeleteConfirm() {
			if ( ! deleteBtn || ! confirmPanel ) {
				return;
			}
			const wasConfirming = ! confirmPanel.hidden;
			deleteBtn.hidden = false;
			confirmPanel.hidden = true;
			if ( confirmYes ) {
				confirmYes.removeAttribute( 'aria-disabled' );
				confirmYes.textContent = __( 'Yes, delete', 'quickpostr' );
			}
			// The confirm buttons just vanished; hand focus back to Delete
			// while the menu is still open so it is not stranded.
			if ( wasConfirming && ! menu.hidden ) {
				deleteBtn.focus();
			}
		}

		function handleDeleted() {
			closeMenu();
			const card = wrapper.closest( 'article, li, .wp-block-post' );
			moveFocusAway( card, toggle );
			speak( __( 'Post deleted.', 'quickpostr' ) );
			if ( card ) {
				removeCard( card );
			}
		}

		function handleFailed() {
			resetDeleteConfirm();
			showDeleteError();
		}

		if ( deleteBtn && confirmPanel && confirmYes && confirmNo ) {
			deleteBtn.addEventListener( 'click', function () {
				clearDeleteError();
				deleteBtn.hidden = true;
				confirmPanel.hidden = false;
				confirmYes.focus();
			} );

			confirmNo.addEventListener( 'click', function () {
				resetDeleteConfirm();
			} );

			confirmYes.addEventListener( 'click', function () {
				// aria-disabled, not disabled: disabling the focused button
				// would drop keyboard focus to the page.
				if ( confirmYes.getAttribute( 'aria-disabled' ) === 'true' ) {
					return;
				}
				confirmYes.setAttribute( 'aria-disabled', 'true' );
				confirmYes.textContent = __( 'Deleting…', 'quickpostr' );

				const url =
					( cfg.restUrl || '' ).replace( /\/$/, '' ) +
					'/wp/v2/posts/' +
					postId;

				fetch( url, {
					method: 'DELETE',
					headers: { 'X-WP-Nonce': cfg.nonce || '' },
					credentials: 'same-origin',
				} )
					.then( function ( res ) {
						if ( res.ok ) {
							handleDeleted();
						} else {
							handleFailed();
						}
					} )
					.catch( handleFailed );
			} );
		}

		return function () {
			resetDeleteConfirm();
			clearDeleteError();
		};
	}

	/**
	 * Find the actions toggle of the nearest sibling card, looking forward
	 * first and then backward.
	 *
	 * @param {Element} card The card about to be removed.
	 * @return {HTMLElement|null} A toggle button to focus, or null.
	 */
	function neighbourToggle( card ) {
		const dirs = [ 'nextElementSibling', 'previousElementSibling' ];
		for ( let d = 0; d < dirs.length; d++ ) {
			let sibling = card[ dirs[ d ] ];
			while ( sibling ) {
				const found = sibling.querySelector(
					'.qp-post-actions__toggle'
				);
				if ( found ) {
					return found;
				}
				sibling = sibling[ dirs[ d ] ];
			}
		}
		return null;
	}

	/**
	 * Move focus somewhere sensible before the card is removed.
	 *
	 * @param {Element|null} card   The card being removed, if any.
	 * @param {HTMLElement}  toggle This block's kebab button.
	 */
	function moveFocusAway( card, toggle ) {
		let target = card ? neighbourToggle( card ) : toggle;
		if ( ! target ) {
			target = document.querySelector( 'main, h1' );
			if ( target && ! target.hasAttribute( 'tabindex' ) ) {
				target.setAttribute( 'tabindex', '-1' );
			}
		}
		if ( target ) {
			target.focus();
		}
	}

	/**
	 * Fade a deleted post's card out, then take it out of the DOM.
	 *
	 * @param {Element} card The card to remove.
	 */
	function removeCard( card ) {
		card.style.transition = 'opacity 200ms ease';
		card.style.opacity = '0';
		setTimeout( function () {
			card.remove();
		}, 210 );
	}

	if ( document.readyState === 'loading' ) {
		document.addEventListener( 'DOMContentLoaded', init );
	} else {
		init();
	}
} )();
