<?php
/**
 * Plugin Name:       QuickPostr Test Extension
 * Description:       E2E fixture companion for QuickPostr. Registers a "note" chip and tray and a standalone "pin" chip so the extension API is exercised by a real second plugin. Not for production.
 * Version:           1.0.0
 * Requires Plugins:  quickpostr
 * Requires at least: 6.7
 * Requires PHP:      8.1
 * License:           GPL-2.0-or-later
 *
 * @package QuickPostr
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Register the companion's script. Plain JS against the wp.element global, so
 * the fixture needs no build step; a real companion would use @wordpress/scripts.
 */
function quickpostr_test_extension_register_script(): void {
	// E2E switch. With this option set the PHP half stays registered while the
	// script never is, which is what a companion with a broken build or a
	// dequeued script looks like to QuickPostr: the chip must simply not appear.
	if ( get_option( 'quickpostr_test_extension_no_script' ) ) {
		return;
	}

	wp_register_script(
		'quickpostr-test-extension',
		plugins_url( 'extension.js', __FILE__ ),
		array( 'quickpostr-extensions', 'wp-element' ),
		'1.0.0',
		array( 'in_footer' => true )
	);
}
add_action( 'init', 'quickpostr_test_extension_register_script' );

/**
 * Register the "note" extension with QuickPostr.
 */
function quickpostr_test_extension_register(): void {
	quickpostr_register_extension(
		'note',
		array(
			'script'        => 'quickpostr-test-extension',
			'schema'        => array(
				'type'      => 'string',
				'maxLength' => 100,
			),
			'save_callback' => static function ( $value, WP_Post $post ): void {
				update_post_meta( $post->ID, '_qp_test_note', sanitize_text_field( $value ) );
			},
			'config'        => static fn(): array => array( 'placeholder' => 'Add a note' ),
		)
	);
}
add_action( 'quickpostr_register_extensions', 'quickpostr_test_extension_register' );

/**
 * Register the standalone "pin" extension: a value that is a post by itself.
 */
function quickpostr_test_extension_register_pin(): void {
	quickpostr_register_extension(
		'pin',
		array(
			'script'        => 'quickpostr-test-extension',
			'schema'        => array(
				'type'      => 'string',
				'minLength' => 1,
				'maxLength' => 100,
			),
			'save_callback' => static function ( $value, WP_Post $post ): void {
				update_post_meta( $post->ID, '_qp_test_pin', sanitize_text_field( $value ) );
			},
			'standalone'    => true,
		)
	);
}
add_action( 'quickpostr_register_extensions', 'quickpostr_test_extension_register_pin' );

/**
 * Title a pinned post from what the save callback stored, the way a real
 * companion titles a post from its own saved data.
 *
 * @param string  $title The title QuickPostr generated.
 * @param WP_Post $post  The post.
 * @return string
 */
function quickpostr_test_extension_title( string $title, WP_Post $post ): string {
	$pin = get_post_meta( $post->ID, '_qp_test_pin', true );

	return '' !== $pin ? 'Pinned ' . $pin : $title;
}
add_filter( 'quickpostr_generated_title', 'quickpostr_test_extension_title', 10, 2 );
