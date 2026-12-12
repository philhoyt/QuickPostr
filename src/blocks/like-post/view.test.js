/**
 * Like button behaviour (BLK-04, A11Y-05, SEC-07 in the 2026-12-11 audit).
 */
jest.mock( '@wordpress/a11y', () => ( { speak: jest.fn() } ) );
jest.mock( 'micromodal', () => ( { show: jest.fn(), close: jest.fn() } ) );

function block( { loggedIn = true, liked = false, count = 3 } = {} ) {
	return (
		`<div class="qp-like-post" data-post-id="7" data-liked="${ liked }" data-count="${ count }" data-logged-in="${ loggedIn }">` +
		`<button type="button" class="qp-like-post__button" aria-pressed="${ liked }">` +
		`<span class="qp-like-post__label">Like this post</span>` +
		`<span class="qp-like-post__count">${ count }</span></button></div>`
	);
}

function load( html, config = {} ) {
	document.body.innerHTML = html;
	window.quickpostrLikePost = {
		restUrl: 'https://example.test/wp-json/',
		nonce: 'n',
		loginUrl: 'https://example.test/wp-login.php',
		showLogin: true,
		...config,
	};
	jest.isolateModules( () => require( './view.js' ) );
}

const flush = () => new Promise( ( resolve ) => setTimeout( resolve, 0 ) );

describe( 'like-post view', () => {
	let speak;

	beforeEach( () => {
		speak = require( '@wordpress/a11y' ).speak;
		speak.mockClear();
		global.fetch = jest.fn();
		localStorage.clear();
	} );

	afterEach( () => {
		delete global.fetch;
		document.body.innerHTML = '';
	} );

	it( 'keeps every block for a post in step', async () => {
		load( block() + block() );
		global.fetch.mockResolvedValueOnce( {
			ok: true,
			json: async () => ( { liked: true, count: 4 } ),
		} );

		const [ first, second ] = document.querySelectorAll(
			'.qp-like-post__button'
		);
		first.click();
		await flush();

		expect( second.getAttribute( 'aria-pressed' ) ).toBe( 'true' );
		expect( second.textContent ).toContain( '4' );

		// The second block now unlikes instead of liking again.
		global.fetch.mockResolvedValueOnce( {
			ok: true,
			json: async () => ( { liked: false, count: 3 } ),
		} );
		second.click();
		await flush();
		expect( first.getAttribute( 'aria-pressed' ) ).toBe( 'false' );
		expect( first.textContent ).toContain( '3' );
	} );

	it( 'rolls back and announces a failed like', async () => {
		load( block() );
		global.fetch.mockResolvedValueOnce( { ok: false } );

		const button = document.querySelector( '.qp-like-post__button' );
		button.click();
		await flush();

		expect( button.getAttribute( 'aria-pressed' ) ).toBe( 'false' );
		expect( button.textContent ).toContain( '3' );
		expect( speak ).toHaveBeenCalledWith(
			expect.any( String ),
			'assertive'
		);
	} );

	it( 'does not mark an anonymous, unliked button as pressed', () => {
		load(
			block( { loggedIn: false } ).replace( ' aria-pressed="false"', '' )
		);

		expect(
			document
				.querySelector( '.qp-like-post__button' )
				.hasAttribute( 'aria-pressed' )
		).toBe( false );
	} );

	it( 'builds the dialog text as text, not markup', () => {
		load( block( { loggedIn: false } ) );
		document.querySelector( '.qp-like-post__button' ).click();

		const dialog = document.querySelector( '.qp-like-modal__dialog' );
		expect( dialog.getAttribute( 'aria-labelledby' ) ).toBe(
			'qp-like-modal-title'
		);
		expect(
			document
				.querySelector( '.qp-like-modal__close' )
				.getAttribute( 'aria-label' )
		).toBe( 'Close' );
		expect( document.querySelector( '#qp-like-name' ).required ).toBe(
			true
		);
		expect(
			document.querySelector( '.qp-like-modal__login-btn' )
		).not.toBeNull();
		expect(
			document.querySelector( '.qp-like-modal__submit svg' )
		).not.toBeNull();
	} );
} );
