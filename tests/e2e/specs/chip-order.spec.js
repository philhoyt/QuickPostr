/**
 * The Plugins-screen Settings link and the Chip Order setting.
 *
 * Reorders the chips under Settings > QuickPostr and checks the front-end
 * composer follows. The fixture companion's "note" chip is the one moved, so
 * the spec proves a companion chip can sit ahead of the built-in ones.
 */
const { test, expect } = require( '../fixtures' );
const { wp } = require( '../wp-cli' );

/**
 * The chips in the composer's meta bar, in document order.
 *
 * @param {import('@playwright/test').Locator} root The composer root.
 * @return {Promise<string[]>} One class string per chip.
 */
function chipClasses( root ) {
	return root
		.locator( '.qp-composer__meta-bar .qp-chip' )
		.evaluateAll( ( chips ) => chips.map( ( chip ) => chip.className ) );
}

test.describe( 'Settings: chip order', () => {
	test.afterEach( () => {
		// Leave the site on the default order for the other specs.
		// The key is absent when the spec failed before saving.
		try {
			wp( [
				'option',
				'patch',
				'delete',
				'quickpostr_settings',
				'chip_order',
			] );
		} catch {}
	} );

	test( 'links to the settings page and reorders the composer chips', async ( {
		page,
		admin,
		composerPage,
	} ) => {
		await admin.visitAdminPage( 'plugins.php' );
		await page
			.locator( 'tr[data-slug="quickpostr"] .row-actions' )
			.getByRole( 'link', { name: 'Settings' } )
			.click();
		await expect(
			page.getByRole( 'heading', { name: 'QuickPostr Settings' } )
		).toBeVisible();

		const rows = page.locator( '.quickpostr-chip-order li' );
		await expect( rows ).toHaveText( [ /Title/, /Date/, /Note/, /Pin/ ] );

		// Two moves from the keyboard take Note from third to first.
		const up = page.getByRole( 'button', { name: 'Move Note up' } );
		await up.focus();
		await page.keyboard.press( 'Enter' );
		await expect( up ).toBeFocused();
		await page.keyboard.press( 'Enter' );
		await expect( rows ).toHaveText( [ /Note/, /Title/, /Date/, /Pin/ ] );

		await page.getByRole( 'button', { name: 'Save Changes' } ).click();
		await expect(
			page.locator( '#setting-error-settings_updated' )
		).toBeVisible();
		await expect( rows ).toHaveText( [ /Note/, /Title/, /Date/, /Pin/ ] );

		await page.goto( composerPage.link );
		const root = page.locator( '.quickpostr-composer-root' );
		await expect( root.getByTestId( 'qp-test-note-chip' ) ).toBeVisible();

		const classes = await chipClasses( root );
		expect( classes[ 0 ] ).toContain( 'qp-chip--note' );
		expect( classes[ 1 ] ).toContain( 'qp-chip--title' );
		expect( classes[ 2 ] ).toContain( 'qp-chip--date' );
	} );
} );
