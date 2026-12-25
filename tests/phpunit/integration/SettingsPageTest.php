<?php
/**
 * Integration coverage for the settings page's Plugins-screen link and the
 * Chip Order setting.
 *
 * @package QuickPostr
 */

namespace QuickPostr\Tests\Integration;

use QuickPostr_Extensions;
use QuickPostr_Settings;

/**
 * Settings link, chip rows and the order handed to the composer.
 */
final class SettingsPageTest extends QuickPostrTestCase {

	public function tear_down(): void {
		delete_option( QuickPostr_Settings::OPTION_KEY );
		QuickPostr_Extensions::reset();
		parent::tear_down();
	}

	/**
	 * Register a throwaway extension.
	 *
	 * @param string $name  Extension name.
	 * @param array  $extra Extra registration args.
	 */
	private function register( string $name, array $extra = array() ): void {
		QuickPostr_Extensions::register(
			$name,
			array_merge(
				array(
					'script'        => 'quickpostr-composer-view',
					'schema'        => array( 'type' => 'string' ),
					'save_callback' => '__return_null',
				),
				$extra
			)
		);
	}

	public function test_plugins_screen_row_gets_a_settings_link_first(): void {
		$links = apply_filters(
			'plugin_action_links_' . plugin_basename( QUICKPOSTR_PATH . 'quickpostr.php' ),
			array( 'deactivate' => '<a href="#">Deactivate</a>' )
		);

		$this->assertSame( array( 'settings', 'deactivate' ), array_keys( $links ) );
		$this->assertStringContainsString( 'options-general.php?page=quickpostr', $links['settings'] );
	}

	public function test_chip_rows_list_built_ins_then_extensions_by_default(): void {
		QuickPostr_Extensions::reset();
		$this->register( 'star-rating' );
		$this->register( 'watched', array( 'label' => 'Watch log' ) );

		$this->assertSame(
			array(
				'title'       => 'Title',
				'date'        => 'Date',
				'star-rating' => 'Star Rating',
				'watched'     => 'Watch log',
			),
			QuickPostr_Settings::chip_rows()
		);
	}

	public function test_chip_rows_follow_the_saved_order_and_append_new_chips(): void {
		QuickPostr_Extensions::reset();
		$this->register( 'rating' );
		$this->register( 'watched' );
		update_option(
			QuickPostr_Settings::OPTION_KEY,
			array( 'chip_order' => array( 'watched', 'gone', 'date' ) )
		);

		$this->assertSame(
			array( 'watched', 'date', 'title', 'rating' ),
			array_keys( QuickPostr_Settings::chip_rows() )
		);
	}

	public function test_the_field_posts_each_key_in_row_order(): void {
		QuickPostr_Extensions::reset();
		update_option( QuickPostr_Settings::OPTION_KEY, array( 'chip_order' => array( 'date', 'title' ) ) );

		ob_start();
		( new QuickPostr_Settings() )->field_chip_order();
		$html = ob_get_clean();

		$this->assertSame(
			1,
			preg_match_all( '/name="quickpostr_settings\[chip_order\]\[\]" value="([a-z-]+)"/', $html, $found ) > 0 ? 1 : 0
		);
		$this->assertSame( array( 'date', 'title' ), $found[1] );
		$this->assertStringContainsString( 'aria-label="Move Date down"', $html );
	}

	public function test_the_composer_config_carries_the_saved_order(): void {
		wp_set_current_user( self::factory()->user->create( array( 'role' => 'administrator' ) ) );
		update_option( QuickPostr_Settings::OPTION_KEY, array( 'chip_order' => array( 'date', 'title' ) ) );

		$blocks = parse_blocks( '<!-- wp:quickpostr/composer /-->' );
		render_block( $blocks[0] );
		$inline = implode( '', (array) wp_scripts()->get_data( 'quickpostr-composer-view', 'before' ) );

		$this->assertStringContainsString( '"chipOrder":["date","title"]', $inline );
	}
}
