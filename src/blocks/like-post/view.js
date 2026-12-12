import MicroModal from 'micromodal';
import { __ } from '@wordpress/i18n';
import { speak } from '@wordpress/a11y';

/**
 * Like Post — front-end view script.
 *
 * Logged-in users: click toggles like/unlike via REST, optimistic UI.
 * Logged-out users: click opens a modal (via Micromodal) with a login link
 * and a name/email form for anonymous likes. Anonymous liked state is tracked
 * in localStorage.
 */
( function () {
	const config = window.quickpostrLikePost;
	if ( ! config ) {
		return;
	}

	const MODAL_ID = 'qp-like-modal';

	// localStorage key prefix marking a post an anonymous visitor has liked.
	const STORAGE_PREFIX = 'qp_liked_';

	/**
	 * REST URL that toggles (or, anonymously, adds) a like on a post.
	 *
	 * @param {string} postId Post ID.
	 * @return {string} The like endpoint URL.
	 */
	function likeUrl( postId ) {
		return config.restUrl + 'quickpostr/v1/posts/' + postId + '/like';
	}

	const HEART_SVG =
		'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" class="qp-like-post__icon"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>';

	// ── Modal (singleton injected once into document.body) ────────────────────

	let modal = null;
	let currentWrapper = null;

	/**
	 * Like state per post ID, shared by every like block for that post, so a
	 * page showing one post twice (a feed plus a sidebar) stays consistent.
	 *
	 * @type {Map<string, {liked: boolean, count: number, pending: boolean}>}
	 */
	const postState = new Map();

	const CLOSE_SVG =
		'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" width="18" height="18"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>';

	/**
	 * Create an element. Strings in `children` become text nodes, so a
	 * translation can never inject markup; only the constant SVG icons go in
	 * through `html`.
	 *
	 * @param {string}                  tag      Tag name.
	 * @param {Object}                  attrs    Attributes; `html` sets innerHTML from a constant.
	 * @param {Array<string|Node|null>} children Child nodes or text.
	 * @return {HTMLElement} The element.
	 */
	function h( tag, attrs = {}, children = [] ) {
		const el = document.createElement( tag );
		Object.keys( attrs ).forEach( function ( key ) {
			if ( key === 'html' ) {
				el.innerHTML = attrs.html;
			} else if ( attrs[ key ] === true ) {
				el.setAttribute( key, '' );
			} else {
				el.setAttribute( key, attrs[ key ] );
			}
		} );
		children.forEach( function ( child ) {
			if ( child !== null ) {
				el.append( child );
			}
		} );
		return el;
	}

	function buildLoginSection() {
		return [
			h( 'div', { class: 'qp-like-modal__login-section' }, [
				h( 'p', { class: 'qp-like-modal__login-desc' }, [
					__(
						'Log in to like and unlike posts on future visits.',
						'quickpostr'
					),
				] ),
				h( 'a', { href: '', class: 'qp-like-modal__login-btn' }, [
					__( 'Log In', 'quickpostr' ),
				] ),
			] ),
			h(
				'div',
				{ class: 'qp-like-modal__divider', 'aria-hidden': 'true' },
				[ h( 'span', {}, [ __( 'or', 'quickpostr' ) ] ) ]
			),
		];
	}

	function buildForm() {
		const submit = h( 'button', {
			type: 'submit',
			class: 'qp-like-modal__submit',
			html: HEART_SVG,
		} );
		submit.append( ' ' + __( 'Like this post', 'quickpostr' ) );

		return h( 'form', { class: 'qp-like-modal__form', novalidate: true }, [
			h( 'div', {
				class: 'qp-like-modal__error',
				role: 'alert',
				hidden: true,
			} ),
			h(
				'label',
				{ class: 'qp-like-modal__label', for: 'qp-like-name' },
				[ __( 'Name', 'quickpostr' ) ]
			),
			h( 'input', {
				class: 'qp-like-modal__input',
				id: 'qp-like-name',
				type: 'text',
				name: 'name',
				required: true,
				autocomplete: 'name',
			} ),
			h(
				'label',
				{ class: 'qp-like-modal__label', for: 'qp-like-email' },
				[
					__( 'Email', 'quickpostr' ) + ' ',
					h( 'span', { class: 'qp-like-modal__optional' }, [
						__( '(optional)', 'quickpostr' ),
					] ),
				]
			),
			h( 'input', {
				class: 'qp-like-modal__input',
				id: 'qp-like-email',
				type: 'email',
				name: 'email',
				autocomplete: 'email',
			} ),
			submit,
		] );
	}

	function buildModal() {
		const dialog = h(
			'div',
			{
				class: 'qp-like-modal__dialog',
				role: 'dialog',
				'aria-modal': 'true',
				'aria-labelledby': 'qp-like-modal-title',
			},
			[
				h( 'button', {
					type: 'button',
					class: 'qp-like-modal__close',
					'aria-label': __( 'Close', 'quickpostr' ),
					'data-micromodal-close': true,
					html: CLOSE_SVG,
				} ),
				h(
					'h2',
					{
						id: 'qp-like-modal-title',
						class: 'qp-like-modal__title',
					},
					[ __( 'Like this post', 'quickpostr' ) ]
				),
				...( config.showLogin ? buildLoginSection() : [] ),
				buildForm(),
			]
		);

		const el = h(
			'div',
			{ id: MODAL_ID, class: 'qp-like-modal', 'aria-hidden': 'true' },
			[
				h(
					'div',
					{
						class: 'qp-like-modal__backdrop',
						tabindex: '-1',
						'data-micromodal-close': true,
					},
					[ dialog ]
				),
			]
		);

		el.querySelector( '.qp-like-modal__form' ).addEventListener(
			'submit',
			function ( e ) {
				e.preventDefault();
				submitAnonymousLike();
			}
		);

		document.body.appendChild( el );
		return el;
	}

	function getModal() {
		if ( ! modal ) {
			modal = buildModal();
		}
		return modal;
	}

	function openModal( wrapper ) {
		currentWrapper = wrapper;
		const m = getModal();

		const loginBtn = m.querySelector( '.qp-like-modal__login-btn' );
		if ( loginBtn ) {
			loginBtn.href =
				config.loginUrl +
				'?redirect_to=' +
				encodeURIComponent( window.location.href );
		}

		const errorEl = m.querySelector( '.qp-like-modal__error' );
		errorEl.hidden = true;
		errorEl.textContent = '';

		MicroModal.show( MODAL_ID, {
			disableScroll: true,
			onClose() {
				currentWrapper = null;
			},
		} );
	}

	function submitAnonymousLike() {
		if ( ! currentWrapper ) {
			return;
		}

		const m = getModal();
		const nameInput = m.querySelector( '#qp-like-name' );
		const postId = currentWrapper.dataset.postId;

		const name = nameInput.value.trim();
		if ( ! name ) {
			nameInput.focus();
			return;
		}

		const emailInput = m.querySelector( '#qp-like-email' );
		const submitBtn = m.querySelector( '.qp-like-modal__submit' );
		const errorEl = m.querySelector( '.qp-like-modal__error' );

		submitBtn.disabled = true;
		errorEl.hidden = true;

		const body = { name };
		const email = emailInput.value.trim();
		if ( email ) {
			body.email = email;
		}

		fetch( likeUrl( postId ), {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify( body ),
		} )
			.then( function ( response ) {
				if ( ! response.ok ) {
					return response.json().then( function ( d ) {
						throw new Error(
							d.message || __( 'Request failed', 'quickpostr' )
						);
					} );
				}
				return response.json();
			} )
			.then( function ( data ) {
				try {
					localStorage.setItem( STORAGE_PREFIX + postId, 'true' );
				} catch ( e ) {
					// localStorage unavailable — state won't persist across page loads.
				}
				applyLikedToAllBlocks( postId, true, data.count );
				MicroModal.close( MODAL_ID );
			} )
			.catch( function ( err ) {
				errorEl.textContent =
					err.message ||
					__(
						'Something went wrong. Please try again.',
						'quickpostr'
					);
				errorEl.hidden = false;
				nameInput.focus();
			} )
			.finally( function () {
				submitBtn.disabled = false;
			} );
	}

	/**
	 * Reflect liked state on the button. The accessible name stays "Like
	 * this post" plus the count; aria-pressed carries the state. Once an anonymous
	 * visitor has liked, the button no longer opens the dialog, so drop
	 * aria-haspopup.
	 *
	 * @param {HTMLElement} button The like button.
	 * @param {boolean}     liked  Whether the post is liked.
	 */
	function setLikedState( button, liked ) {
		button.classList.toggle( 'is-liked', liked );
		button.setAttribute( 'aria-pressed', liked ? 'true' : 'false' );
		if ( liked ) {
			button.removeAttribute( 'aria-haspopup' );
		}
	}

	function applyLikedToAllBlocks( postId, liked, count ) {
		const state = postState.get( postId );
		if ( state ) {
			state.liked = liked;
			state.count = count;
		}
		document
			.querySelectorAll( '.qp-like-post[data-post-id="' + postId + '"]' )
			.forEach( function ( wrapper ) {
				const button = wrapper.querySelector( '.qp-like-post__button' );
				const countEl = wrapper.querySelector( '.qp-like-post__count' );
				if ( button ) {
					setLikedState( button, liked );
				}
				if ( countEl ) {
					countEl.textContent = count;
				}
			} );
	}

	// ── Per-block init ─────────────────────────────────────────────────────────

	/**
	 * The shared state for a post, seeded from the first block rendered for it.
	 *
	 * @param {HTMLElement} wrapper A like block.
	 * @return {{liked: boolean, count: number, pending: boolean}} State.
	 */
	function stateFor( wrapper ) {
		const postId = wrapper.dataset.postId;
		if ( ! postState.has( postId ) ) {
			postState.set( postId, {
				liked: wrapper.dataset.liked === 'true',
				count: parseInt( wrapper.dataset.count, 10 ) || 0,
				pending: false,
			} );
		}
		return postState.get( postId );
	}

	/**
	 * Toggle a logged-in user's like, optimistically across every block for
	 * the post, rolling back and announcing the failure if the request fails.
	 *
	 * @param {string} postId Post ID.
	 */
	function toggleLike( postId ) {
		const state = postState.get( postId );
		if ( state.pending ) {
			return;
		}
		state.pending = true;

		const prevLiked = state.liked;
		const prevCount = state.count;
		const nextLiked = ! prevLiked;

		applyLikedToAllBlocks(
			postId,
			nextLiked,
			nextLiked ? prevCount + 1 : prevCount - 1
		);

		fetch( likeUrl( postId ), {
			method: 'POST',
			headers: {
				'X-WP-Nonce': config.nonce,
				'Content-Type': 'application/json',
			},
		} )
			.then( function ( response ) {
				if ( ! response.ok ) {
					throw new Error( 'Request failed' );
				}
				return response.json();
			} )
			.then( function ( data ) {
				applyLikedToAllBlocks( postId, data.liked, data.count );
			} )
			.catch( function () {
				applyLikedToAllBlocks( postId, prevLiked, prevCount );
				speak(
					__(
						'Your like could not be saved. Please try again.',
						'quickpostr'
					),
					'assertive'
				);
			} )
			.finally( function () {
				state.pending = false;
			} );
	}

	function initLikePost( wrapper ) {
		const button = wrapper.querySelector( '.qp-like-post__button' );
		const countEl = wrapper.querySelector( '.qp-like-post__count' );
		if ( ! button || ! countEl ) {
			return;
		}

		const postId = wrapper.dataset.postId;
		const loggedIn = wrapper.dataset.loggedIn === 'true';
		const state = stateFor( wrapper );

		if ( ! loggedIn ) {
			try {
				if (
					localStorage.getItem( STORAGE_PREFIX + postId ) === 'true'
				) {
					state.liked = true;
				}
			} catch ( e ) {
				// localStorage unavailable.
			}
		}

		// The server rendered every block for this post in the same state;
		// only an anonymous like remembered in this browser differs from it.
		if ( ! loggedIn && state.liked ) {
			setLikedState( button, true );
		}

		button.addEventListener( 'click', function () {
			if ( loggedIn ) {
				toggleLike( postId );
				return;
			}
			if ( ! state.liked ) {
				openModal( wrapper );
			}
			// Anonymous visitors cannot unlike.
		} );
	}

	function init() {
		document.querySelectorAll( '.qp-like-post' ).forEach( initLikePost );
	}

	if ( document.readyState === 'loading' ) {
		document.addEventListener( 'DOMContentLoaded', init );
	} else {
		init();
	}
} )();
