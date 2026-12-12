<?php
/**
 * Plugin Name:       QuickPostr
 * Plugin URI:        https://github.com/philhoyt/QuickPostr
 * Description:       A front-end, social-style post composer for WordPress. Place the Composer block anywhere, post like it's social media.
 * Version:           0.22.0
 * Requires at least: 6.7
 * Requires PHP:      8.1
 * Author:            Phil Hoyt
 * License:           GPL-2.0-or-later
 * License URI:       https://www.gnu.org/licenses/gpl-2.0.html
 * Text Domain:       quickpostr
 * Domain Path:       /languages
 *
 * @package QuickPostr
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

define( 'QUICKPOSTR_VERSION', '0.22.0' );
define( 'QUICKPOSTR_PATH', plugin_dir_path( __FILE__ ) );
define( 'QUICKPOSTR_URL', plugin_dir_url( __FILE__ ) );

require_once QUICKPOSTR_PATH . 'includes/class-quickpostr.php';
require_once QUICKPOSTR_PATH . 'includes/class-settings.php';
require_once QUICKPOSTR_PATH . 'includes/class-lock.php';
require_once QUICKPOSTR_PATH . 'includes/class-rate-limit.php';
require_once QUICKPOSTR_PATH . 'includes/class-rest.php';
require_once QUICKPOSTR_PATH . 'includes/class-manifest.php';
require_once QUICKPOSTR_PATH . 'includes/class-privacy.php';
require_once QUICKPOSTR_PATH . 'includes/class-extensions.php';
require_once QUICKPOSTR_PATH . 'includes/functions.php';

// Plugin Update Checker — GitHub release-based updates.
$quickpostr_puc = QUICKPOSTR_PATH . 'lib/plugin-update-checker/plugin-update-checker.php';
if ( file_exists( $quickpostr_puc ) ) {
	require_once $quickpostr_puc;
	$quickpostr_update_checker = YahnisElsts\PluginUpdateChecker\v5\PucFactory::buildUpdateChecker(
		'https://github.com/philhoyt/QuickPostr/',
		__FILE__,
		'quickpostr'
	);

	$quickpostr_update_checker_api = $quickpostr_update_checker->getVcsApi();
	if ( method_exists( $quickpostr_update_checker_api, 'enableReleaseAssets' ) ) {
		// Only a .zip asset counts, and a release without one is skipped. The
		// default PREFER_RELEASE_ASSETS falls back to GitHub's source archive,
		// which installs as <Repo>-<tag>/ and breaks the plugin directory.
		// Without the filter the first asset wins, GitHub lists assets by name,
		// so an asset named ahead of quickpostr.zip would be installed (PCLZIP_ERR_BAD_FORMAT).
		$quickpostr_update_checker_api->enableReleaseAssets( '/\.zip$/', $quickpostr_update_checker_api::REQUIRE_RELEASE_ASSETS );
	}
}

register_activation_hook( __FILE__, 'quickpostr_activate' );
register_deactivation_hook( __FILE__, 'quickpostr_deactivate' );

/**
 * Plugin activation: register the PWA rewrite rules and flush.
 *
 * The QuickPostr_Manifest rules are normally added on `init`, which has not
 * run for a freshly activated plugin — so they are registered here explicitly
 * before flushing, otherwise the manifest/share/service-worker routes 404
 * until permalinks are next saved.
 *
 * Term seeding and the cleanup cron are not done here: activation does not
 * fire on updates, so they live in QuickPostr::maybe_upgrade(), which runs on
 * the next request because the version option is cleared below.
 */
function quickpostr_activate(): void {
	$quickpostr_manifest = new QuickPostr_Manifest();
	$quickpostr_manifest->register_rewrite_rules();
	flush_rewrite_rules();
	delete_option( QuickPostr::VERSION_OPTION );
}

/**
 * Plugin deactivation: clear the cleanup cron and flush rewrite rules.
 */
function quickpostr_deactivate(): void {
	( new QuickPostr_Manifest() )->clear_cleanup();
	flush_rewrite_rules();
}

/**
 * Bootstrap the plugin.
 */
function quickpostr_init(): void {
	$plugin = new QuickPostr();
	$plugin->init();
}
add_action( 'plugins_loaded', 'quickpostr_init' );
