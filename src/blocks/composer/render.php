<?php
/**
 * Server-side render for the QuickPostr Composer block.
 *
 * Performs the auth gate and mounts the React composer for qualified users.
 *
 * @package QuickPostr
 *
 * @var array  $attributes Block attributes.
 * @var string $content    Inner block content (unused — dynamic block).
 * @var object $block      The WP_Block instance.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

if ( ! is_user_logged_in() || ! current_user_can( 'edit_posts' ) ) {
	return;
}

// Visibility only: the composer renders for the roles chosen in Settings →
// QuickPostr. It is not a security boundary; the REST routes it calls run
// core's own capability checks.
$qp_settings     = QuickPostr_Settings::get();
$qp_allowed      = (array) $qp_settings['allowed_roles'];
$quickpostr_user = wp_get_current_user();
$qp_user_roles   = (array) $quickpostr_user->roles;

if ( ! array_intersect( $qp_user_roles, $qp_allowed ) ) {
	return;
}

// The view script and stylesheet are enqueued automatically via block.json.
$qp_avatar_urls = rest_get_avatar_urls( $quickpostr_user->user_email );

$qp_config = array(
	'restUrl'                   => rest_url(),
	'nonce'                     => wp_create_nonce( 'wp_rest' ),
	'currentUser'               => array(
		'id'         => $quickpostr_user->ID,
		'name'       => $quickpostr_user->display_name,
		'avatarUrls' => $qp_avatar_urls,
	),
	'settings'                  => array(
		'defaultStatus'   => $qp_settings['default_status'],
		'defaultCategory' => (int) $qp_settings['default_category'],
	),
	'blockAttrs'                => array(
		'defaultMode'     => $attributes['defaultMode'] ?? 'status',
		'placeholderText' => $attributes['placeholderText'] ?? __( "What's on your mind?", 'quickpostr' ),
	),
	'maxUploadSize'             => wp_max_upload_size(),
	// The translated date format of auto titles, so the preview matches PHP.
	'titleDateFormat'           => QuickPostr::title_date_format(),
	// Clock data for the composer's date control. serverNow is the authoritative
	// anchor: the browser advances it with elapsed time rather than trusting the
	// device clock, which may be wrong or set to another timezone. timezoneString
	// is a PHP timezone name on most sites but a ±HH:MM offset when the site runs
	// on a manual UTC offset, which Intl.DateTimeFormat cannot parse — hence
	// gmtOffset as the fallback.
	'serverNow'                 => current_time( 'Y-m-d\TH:i:s' ),
	'timezoneString'            => wp_timezone_string(),
	'gmtOffset'                 => (float) get_option( 'gmt_offset' ),
	'pwa'                       => array(
		'swUrl' => home_url( '/quickpostr-sw.js' ),
	),
	'videoMuxr'                 => ( function_exists( 'videomuxr_is_configured' ) && videomuxr_is_configured() ) ? array(
		'active'          => true,
		'directUploadUrl' => rest_url( 'videomuxr/v1/direct-upload' ),
		'statusUrl'       => rest_url( 'videomuxr/v1/upload-status' ),
		'nonce'           => wp_create_nonce( 'wp_rest' ),
	) : null,
	'betterBookmarks'           => class_exists( 'Better_Bookmarks' ),
	'geoTagrActive'             => function_exists( 'geo_tagr_get_post_meta' ),
	// True when GeoTagr (0.11.0+) registers the geo extension itself; the
	// composer then leaves the Location chip to GeoTagr's script.
	'geoTagrRegistersExtension' => QuickPostr_Extensions::geotagr_registers_itself(),
	'geoTagrGeocoding'          => ( function_exists( 'geo_tagr_get_post_meta' ) && class_exists( '\\GeoTagr\\Settings' ) ) ? array(
		'provider' => \GeoTagr\Settings::get( 'geocoding_provider', 'nominatim' ),
		'proxyUrl' => rest_url( 'geotagr/v1/geocode' ),
		'nonce'    => wp_create_nonce( 'wp_rest' ),
	) : null,
);

// Companion extensions: their scripts and styles ride along with the composer,
// and their config lands under quickpostrConfig.extensions keyed by name.
$qp_extensions = new QuickPostr_Extensions();
$qp_extensions->enqueue_assets();
$qp_config['extensions'] = $qp_extensions->config_for_js();
$qp_config['chipOrder']  = array_values( (array) QuickPostr_Settings::get()['chip_order'] );

// The media modal backs the photo and video library pickers. Every composer
// can switch to those modes without a reload, so it loads whenever the user
// can use it; MediaDropzone hides the library button when wp.media is absent.
if ( current_user_can( 'upload_files' ) ) {
	wp_enqueue_media();
}

wp_add_inline_script(
	'quickpostr-composer-view',
	'window.quickpostrConfig = ' . wp_json_encode( $qp_config ) . ';',
	'before'
);

// Block wrapper attributes (handles align, color, spacing supports).
$qp_wrapper_attributes = get_block_wrapper_attributes(
	array(
		'class' => 'quickpostr-composer-root',
	)
);
?>
<div <?php echo $qp_wrapper_attributes; // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped ?>>
</div>
