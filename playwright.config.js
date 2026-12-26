/**
 * Playwright configuration.
 *
 * Extends the @wordpress/scripts base config. That config derives the base
 * URL, the `webServer` port it waits on and the REST login target from
 * WP_BASE_URL, and defaults it to the old wp-env tests port (8889). The
 * variable is therefore set before the base config is loaded rather than
 * overriding `use.baseURL` afterwards.
 *
 * `npm run test:e2e` does not need the lookup below: `wp-scripts test-e2e`
 * loads the wp-env config, override file included, and sets WP_BASE_URL
 * itself. The lookup is for a direct `npx playwright test`, so that it hits
 * the same site on a machine that moved it off 8888. Order: WP_BASE_URL,
 * then WP_ENV_PORT, then the gitignored .wp-env.override.json, then
 * .wp-env.json.
 */
const fs = require( 'node:fs' );
const path = require( 'node:path' );

/**
 * The `port` key of a wp-env config file next to this one.
 *
 * @param {string} file File name, e.g. '.wp-env.json'.
 * @return {number|undefined} The port, or undefined when the file or key is absent.
 */
function wpEnvPort( file ) {
	try {
		return JSON.parse(
			fs.readFileSync( path.join( __dirname, file ), 'utf8' )
		).port;
	} catch {
		return undefined;
	}
}

const port =
	process.env.WP_ENV_PORT ||
	wpEnvPort( '.wp-env.override.json' ) ||
	wpEnvPort( '.wp-env.json' ) ||
	8888;

process.env.WP_BASE_URL ??= `http://localhost:${ port }`;

const baseConfig = require( '@wordpress/scripts/config/playwright.config.js' );

module.exports = {
	...baseConfig,
	testDir: './tests/e2e/specs',
};
