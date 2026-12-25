/**
 * A companion extension in the front-end composer.
 *
 * The fixture plugin tests/fixtures/quickpostr-test-extension registers a
 * "note" extension with a chip and a tray. These specs are the proof that a
 * second plugin can add to the composer with no QuickPostr code changes, and
 * that losing the companion's JS costs nothing but the chip.
 */
const { test, expect, forceDelete } = require( '../fixtures' );
const { wp } = require( '../wp-cli' );

/**
 * Find the post the composer just created and return its ID.
 *
 * @param {import('@wordpress/e2e-test-utils-playwright').RequestUtils} requestUtils
 * @param {string}                                                      text         Unique body text.
 * @return {Promise<number>} The post ID.
 */
async function waitForPost( requestUtils, text ) {
	let id = null;
	await expect
		.poll(
			async () => {
				const posts = await requestUtils.rest( {
					path: '/wp/v2/posts',
					params: { search: text, per_page: 1, context: 'edit' },
				} );
				if ( posts.length ) {
					id = posts[ 0 ].id;
				}
				return posts.length;
			},
			{ timeout: 20_000 }
		)
		.toBe( 1 );
	return id;
}

test.describe( 'Composer: companion extension', () => {
	test( 'renders the fixture chip and tray, shares one value, and saves it', async ( {
		page,
		requestUtils,
		composerPage,
	} ) => {
		const text = `E2E extension ${ Date.now() }`;
		const note = 'E2E note';
		let createdId = null;

		try {
			await page.goto( composerPage.link );
			const root = page.locator( '.quickpostr-composer-root' );
			await expect( root ).toBeVisible();

			// The tray renders before anything is typed and reads the context.
			const tray = root.getByTestId( 'qp-test-note-tray' );
			await expect( tray ).toHaveText( 'Note: (none) · 0 chars' );

			await root.locator( '.qp-rich-editor__content' ).click();
			await page.keyboard.type( text );
			await expect( tray ).toHaveText(
				`Note: (none) · ${ text.length } chars`
			);

			// Open the built-in title chip, then the note chip: only one panel
			// may be open, and the extension takes part in that rule.
			await root
				.getByRole( 'button', { name: 'Add a post title (optional)' } )
				.click();
			const titleInput = root.getByRole( 'textbox', {
				name: 'Post title (optional)',
			} );
			await expect( titleInput ).toBeVisible();

			await root.getByRole( 'button', { name: 'Add note' } ).click();
			const noteInput = root.getByRole( 'textbox', { name: 'Note' } );
			await expect( noteInput ).toBeVisible();
			await expect( titleInput ).toBeHidden();

			// The config callback's value reaches the chip.
			await expect( noteInput ).toHaveAttribute(
				'placeholder',
				'Add a note'
			);

			await noteInput.fill( note );
			// Chip and tray read the same value.
			await expect( tray ).toHaveText(
				`Note: ${ note } · ${ text.length } chars`
			);
			await expect(
				root.getByRole( 'button', {
					name: `Note: ${ note }. Change it.`,
				} )
			).toBeVisible();

			await root
				.getByRole( 'button', { name: 'Post', exact: true } )
				.click();

			createdId = await waitForPost( requestUtils, text );

			// The companion's save_callback wrote the meta it owns.
			expect(
				wp( [
					'post',
					'meta',
					'get',
					String( createdId ),
					'_qp_test_note',
				] )
			).toBe( note );
		} finally {
			if ( createdId ) {
				await forceDelete( requestUtils, 'posts', createdId );
			}
		}
	} );

	test( 'posts a status with no text when a standalone extension has a value', async ( {
		page,
		requestUtils,
		composerPage,
	} ) => {
		const pin = `E2E pin ${ Date.now() }`;
		let createdId = null;

		try {
			await page.goto( composerPage.link );
			const root = page.locator( '.quickpostr-composer-root' );
			await expect( root ).toBeVisible();

			const post = root.getByRole( 'button', {
				name: 'Post',
				exact: true,
			} );

			// Nothing typed, nothing pinned: there is no post to make. A set
			// value on an ordinary extension does not change that.
			await expect( post ).toBeDisabled();
			await root.getByRole( 'button', { name: 'Add note' } ).click();
			await root.getByRole( 'textbox', { name: 'Note' } ).fill( 'n' );
			await expect( post ).toBeDisabled();

			await root.getByRole( 'button', { name: 'Add pin' } ).click();
			await root.getByRole( 'textbox', { name: 'Pin' } ).fill( pin );
			await expect( post ).toBeEnabled();

			await post.click();

			// The fixture titles the post from the saved pin, so the title is
			// both the way to find it and proof the title filter ran after
			// the save callback.
			createdId = await waitForPost( requestUtils, pin );
			const created = await requestUtils.rest( {
				path: `/wp/v2/posts/${ createdId }`,
				params: { context: 'edit' },
			} );
			expect( created.status ).toBe( 'publish' );
			expect( created.content.raw ).toBe( '' );
			expect( created.title.raw ).toBe( `Pinned ${ pin }` );
		} finally {
			if ( createdId ) {
				await forceDelete( requestUtils, 'posts', createdId );
			}
		}
	} );

	test( 'still posts when the companion script is missing', async ( {
		page,
		requestUtils,
		composerPage,
	} ) => {
		const text = `E2E no-extension ${ Date.now() }`;
		let createdId = null;

		// The PHP side stays active (field registered, chip expected) but the
		// fixture never registers its script, so QuickPostr finds an unknown
		// handle and skips it. Done server-side rather than with page.route():
		// Chromium's page teardown hangs after an intercepted request on this
		// page, and the composer's post-publish reload makes that unavoidable.
		wp( [
			'option',
			'update',
			'quickpostr_test_extension_no_script',
			'1',
		] );

		try {
			await page.goto( composerPage.link );
			const root = page.locator( '.quickpostr-composer-root' );
			await expect( root ).toBeVisible();

			await expect( root.getByTestId( 'qp-test-note-chip' ) ).toHaveCount(
				0
			);
			await expect( root.getByTestId( 'qp-test-note-tray' ) ).toHaveCount(
				0
			);

			await root.locator( '.qp-rich-editor__content' ).click();
			await page.keyboard.type( text );
			await root
				.getByRole( 'button', { name: 'Post', exact: true } )
				.click();

			createdId = await waitForPost( requestUtils, text );
			const post = await requestUtils.rest( {
				path: `/wp/v2/posts/${ createdId }`,
				params: { context: 'edit' },
			} );
			expect( post.status ).toBe( 'publish' );
		} finally {
			wp( [ 'option', 'delete', 'quickpostr_test_extension_no_script' ] );
			if ( createdId ) {
				await forceDelete( requestUtils, 'posts', createdId );
			}
		}
	} );
} );
