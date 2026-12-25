<?php // phpcs:ignore WordPress.Files.FileName.InvalidClassFileName -- short name intentional; class is QuickPostr_Settings.
/**
 * Admin settings page for QuickPostr.
 *
 * @package QuickPostr
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Class QuickPostr_Settings
 *
 * Registers the Settings > QuickPostr admin page and all settings fields.
 */
class QuickPostr_Settings {

	/**
	 * Option key used to store all settings.
	 */
	const OPTION_KEY = 'quickpostr_settings';

	/**
	 * Most chip keys kept in the saved order.
	 */
	const MAX_CHIPS = 50;

	/**
	 * Register hooks.
	 */
	public function init(): void {
		add_action( 'admin_menu', array( $this, 'add_settings_page' ) );
		add_action( 'admin_init', array( $this, 'register_settings' ) );
		add_action( 'admin_enqueue_scripts', array( $this, 'enqueue_admin_assets' ) );
		add_filter(
			'plugin_action_links_' . plugin_basename( QUICKPOSTR_PATH . 'quickpostr.php' ),
			array( $this, 'add_action_link' )
		);
	}

	/**
	 * Put a Settings link first in the plugin's row on the Plugins screen.
	 *
	 * @param array<int|string, string> $links The row's existing action links.
	 * @return array<int|string, string>
	 */
	public function add_action_link( array $links ): array {
		$settings = sprintf(
			'<a href="%1$s">%2$s</a>',
			esc_url( admin_url( 'options-general.php?page=quickpostr' ) ),
			esc_html__( 'Settings', 'quickpostr' )
		);

		return array_merge( array( 'settings' => $settings ), $links );
	}

	/**
	 * Load the chip order script on this plugin's settings page only.
	 *
	 * @param string $hook_suffix The current admin page.
	 */
	public function enqueue_admin_assets( string $hook_suffix ): void {
		if ( 'settings_page_quickpostr' !== $hook_suffix ) {
			return;
		}

		$file  = QUICKPOSTR_PATH . 'build/admin/chip-order.asset.php';
		$asset = file_exists( $file )
			? require $file
			: array(
				'dependencies' => array(),
				'version'      => QUICKPOSTR_VERSION,
			);

		wp_enqueue_script(
			'quickpostr-chip-order',
			QUICKPOSTR_URL . 'build/admin/chip-order.js',
			$asset['dependencies'],
			$asset['version'],
			array( 'in_footer' => true )
		);
		wp_set_script_translations( 'quickpostr-chip-order', 'quickpostr' );
	}

	/**
	 * Return plugin defaults.
	 *
	 * @return array<string, mixed>
	 */
	public static function defaults(): array {
		return array(
			'allowed_roles'         => array( 'administrator', 'editor', 'author' ),
			'default_status'        => 'publish',
			'default_category'      => 0,
			'hide_admin_bar'        => true,
			'hide_admin_bar_admins' => false,
			'front_end_edit'        => true,
			'strip_exif'            => true,
			'composer_page_id'      => 0,
			'chip_order'            => array(),
		);
	}

	/**
	 * Return current settings merged with defaults.
	 *
	 * @return array<string, mixed>
	 */
	public static function get(): array {
		$saved = get_option( self::OPTION_KEY, array() );
		return wp_parse_args( $saved, self::defaults() );
	}

	/**
	 * Register the settings page under Settings menu.
	 */
	public function add_settings_page(): void {
		add_options_page(
			esc_html__( 'QuickPostr Settings', 'quickpostr' ),
			esc_html__( 'QuickPostr', 'quickpostr' ),
			'manage_options',
			'quickpostr',
			array( $this, 'render_settings_page' )
		);
	}

	/**
	 * Register settings, sections, and fields via the WP Settings API.
	 */
	public function register_settings(): void {
		register_setting(
			'quickpostr',
			self::OPTION_KEY,
			array(
				'sanitize_callback' => array( $this, 'sanitize_settings' ),
			)
		);

		add_settings_section(
			'quickpostr_general',
			esc_html__( 'General', 'quickpostr' ),
			'__return_empty_string',
			'quickpostr'
		);

		add_settings_field(
			'allowed_roles',
			esc_html__( 'Show Composer To', 'quickpostr' ),
			array( $this, 'field_allowed_roles' ),
			'quickpostr',
			'quickpostr_general'
		);

		add_settings_field(
			'default_status',
			esc_html__( 'Default Post Status', 'quickpostr' ),
			array( $this, 'field_default_status' ),
			'quickpostr',
			'quickpostr_general'
		);

		add_settings_field(
			'default_category',
			esc_html__( 'Default Category', 'quickpostr' ),
			array( $this, 'field_default_category' ),
			'quickpostr',
			'quickpostr_general'
		);

		$checkboxes = array(
			'hide_admin_bar'        => array(
				'title'       => __( 'Hide Admin Bar', 'quickpostr' ),
				'description' => __( 'Hide the WordPress admin bar for non-administrator roles.', 'quickpostr' ),
			),
			'hide_admin_bar_admins' => array(
				'title'       => __( 'Hide Admin Bar (Administrators)', 'quickpostr' ),
				'description' => __( 'Also hide the WordPress admin bar for administrators.', 'quickpostr' ),
			),
			'front_end_edit'        => array(
				'title'       => __( 'Front-End Post Management', 'quickpostr' ),
				'description' => __( 'Show Edit (opens the WordPress editor) and Delete actions on posts from the front end.', 'quickpostr' ),
			),
			'strip_exif'            => array(
				'title'       => __( 'Strip Photo Metadata', 'quickpostr' ),
				'description' => __( 'Strip EXIF metadata (GPS, camera info) from uploaded images. Requires the Imagick PHP extension.', 'quickpostr' ),
			),
		);

		foreach ( $checkboxes as $key => $field ) {
			add_settings_field(
				$key,
				esc_html( $field['title'] ),
				array( $this, 'field_checkbox' ),
				'quickpostr',
				'quickpostr_general',
				array(
					'key'         => $key,
					'description' => $field['description'],
				)
			);
		}

		add_settings_field(
			'composer_page_id',
			esc_html__( 'Composer Page', 'quickpostr' ),
			array( $this, 'field_composer_page_id' ),
			'quickpostr',
			'quickpostr_general'
		);

		add_settings_field(
			'chip_order',
			esc_html__( 'Chip Order', 'quickpostr' ),
			array( $this, 'field_chip_order' ),
			'quickpostr',
			'quickpostr_general'
		);
	}

	/**
	 * Sanitize and validate settings before saving.
	 *
	 * @param mixed $input Raw input from the form.
	 * @return array<string, mixed>
	 */
	public function sanitize_settings( mixed $input ): array {
		if ( ! is_array( $input ) ) {
			return self::defaults();
		}

		$defaults      = self::defaults();
		$valid_roles   = array_keys( wp_roles()->roles );
		$allowed_roles = array();

		if ( isset( $input['allowed_roles'] ) && is_array( $input['allowed_roles'] ) ) {
			foreach ( $input['allowed_roles'] as $role ) {
				if ( in_array( $role, $valid_roles, true ) ) {
					$allowed_roles[] = $role;
				}
			}
		}

		return array(
			'allowed_roles'         => $allowed_roles ? $allowed_roles : $defaults['allowed_roles'],
			'default_status'        => in_array( $input['default_status'] ?? '', array( 'publish', 'draft' ), true )
									? $input['default_status']
									: $defaults['default_status'],
			'default_category'      => absint( $input['default_category'] ?? 0 ),
			'hide_admin_bar'        => ! empty( $input['hide_admin_bar'] ),
			'hide_admin_bar_admins' => ! empty( $input['hide_admin_bar_admins'] ),
			'front_end_edit'        => ! empty( $input['front_end_edit'] ),
			'strip_exif'            => ! empty( $input['strip_exif'] ),
			'composer_page_id'      => absint( $input['composer_page_id'] ?? 0 ),
			'chip_order'            => self::sanitize_chip_order( $input ),
		);
	}

	/**
	 * Keep only well-formed chip keys, each once, in the order given.
	 *
	 * A key is `title`, `date` or an extension name. Names of extensions that
	 * are not registered right now are kept: a companion that is switched off
	 * for a while gets its place back when it returns.
	 *
	 * @param array<string, mixed> $input Raw settings from the form; reads its chip_order.
	 * @return array<int, string>
	 */
	public static function sanitize_chip_order( array $input ): array {
		$keys = $input['chip_order'] ?? null;
		if ( ! is_array( $keys ) ) {
			return array();
		}

		$order = array();
		foreach ( $keys as $key ) {
			if ( is_string( $key ) && preg_match( '/^[a-z0-9-]+$/', $key ) && ! in_array( $key, $order, true ) ) {
				$order[] = $key;
			}
		}

		return array_slice( $order, 0, self::MAX_CHIPS );
	}

	/**
	 * Every chip the composer can show, in the order it will show them.
	 *
	 * Saved keys come first, in their saved order; chips the saved order does
	 * not mention follow, so a newly activated companion lands at the end.
	 *
	 * @return array<string, string> Label keyed by chip key.
	 */
	public static function chip_rows(): array {
		$labels = array(
			'title' => __( 'Title', 'quickpostr' ),
			'date'  => __( 'Date', 'quickpostr' ),
		);
		foreach ( QuickPostr_Extensions::all() as $name => $extension ) {
			$labels[ $name ] = '' !== $extension['label']
				? $extension['label']
				: ucwords( str_replace( '-', ' ', $name ) );
		}

		$rows = array();
		foreach ( (array) self::get()['chip_order'] as $key ) {
			if ( isset( $labels[ $key ] ) ) {
				$rows[ $key ] = $labels[ $key ];
			}
		}

		return $rows + $labels;
	}

	// -------------------------------------------------------------------------
	// Field renderers
	// -------------------------------------------------------------------------

	/**
	 * Render the allowed_roles multicheck field.
	 */
	public function field_allowed_roles(): void {
		$settings  = self::get();
		$selected  = (array) $settings['allowed_roles'];
		$all_roles = wp_roles()->roles;

		foreach ( $all_roles as $role_key => $role_data ) {
			$checked = in_array( $role_key, $selected, true ) ? ' checked' : '';
			printf(
				'<label><input type="checkbox" name="%1$s[allowed_roles][]" value="%2$s"%3$s> %4$s</label><br>',
				esc_attr( self::OPTION_KEY ),
				esc_attr( $role_key ),
				esc_attr( $checked ),
				esc_html( translate_user_role( $role_data['name'] ) )
			);
		}

		// Visibility only: this is not an access control. Whether a user may
		// publish is decided by WordPress capabilities, exactly as in wp-admin.
		printf(
			'<p class="description">%s</p>',
			esc_html__( 'Controls which roles see the composer on the front end. Who may publish is governed by WordPress capabilities, as in the block editor.', 'quickpostr' )
		);
	}

	/**
	 * Render the default_status select field.
	 */
	public function field_default_status(): void {
		$settings = self::get();
		$current  = $settings['default_status'];
		$options  = array(
			'publish' => esc_html__( 'Published', 'quickpostr' ),
			'draft'   => esc_html__( 'Draft', 'quickpostr' ),
		);

		echo '<select name="' . esc_attr( self::OPTION_KEY ) . '[default_status]">';
		foreach ( $options as $value => $label ) {
			printf(
				'<option value="%1$s"%2$s>%3$s</option>',
				esc_attr( $value ),
				selected( $current, $value, false ),
				esc_html( $label )
			);
		}
		echo '</select>';
	}

	/**
	 * Render the default_category select field.
	 */
	public function field_default_category(): void {
		$settings = self::get();
		wp_dropdown_categories(
			array(
				'name'              => self::OPTION_KEY . '[default_category]',
				'selected'          => (int) $settings['default_category'],
				'show_option_none'  => esc_html__( '— Uncategorized —', 'quickpostr' ),
				'option_none_value' => '0',
				'hide_empty'        => false,
			)
		);
	}

	/**
	 * Render one of the boolean settings as a checkbox.
	 *
	 * @param array $args { key: setting key, description: translated help text }.
	 */
	public function field_checkbox( array $args ): void {
		$settings = self::get();
		printf(
			'<input type="checkbox" name="%1$s[%2$s]" value="1"%3$s> <span class="description">%4$s</span>',
			esc_attr( self::OPTION_KEY ),
			esc_attr( $args['key'] ),
			checked( $settings[ $args['key'] ], true, false ),
			esc_html( $args['description'] )
		);
	}

	/**
	 * Render the composer_page_id page-picker field.
	 *
	 * Selects the page that holds the Composer block. It becomes the PWA
	 * start_url and the page a shared photo is handed off to.
	 */
	public function field_composer_page_id(): void {
		$settings = self::get();
		wp_dropdown_pages(
			array(
				'name'              => esc_attr( self::OPTION_KEY . '[composer_page_id]' ),
				'selected'          => (int) $settings['composer_page_id'],
				'show_option_none'  => esc_html__( '— Select a page —', 'quickpostr' ),
				'option_none_value' => '0',
			)
		);
		printf(
			'<p class="description">%s</p>',
			esc_html__( 'The page containing the Composer block. Used as the PWA start page and the destination when a photo is shared to QuickPostr.', 'quickpostr' )
		);
	}

	/**
	 * Render the chip order list.
	 *
	 * Each row carries its key in a hidden input, so the saved order is the
	 * order of the rows when the form is submitted. The buttons work without
	 * a pointer; the script only moves rows.
	 */
	public function field_chip_order(): void {
		echo '<ol class="quickpostr-chip-order" style="margin:0 0 8px 1.5em">';
		foreach ( self::chip_rows() as $key => $label ) {
			printf(
				'<li style="margin-bottom:6px"><input type="hidden" name="%1$s[chip_order][]" value="%2$s"><span style="display:inline-block;min-width:10em">%3$s</span> <button type="button" class="button button-small" data-move="up" aria-label="%4$s">&uarr;</button> <button type="button" class="button button-small" data-move="down" aria-label="%5$s">&darr;</button></li>',
				esc_attr( self::OPTION_KEY ),
				esc_attr( $key ),
				esc_html( $label ),
				/* translators: %s: chip name, e.g. Date. */
				esc_attr( sprintf( __( 'Move %s up', 'quickpostr' ), $label ) ),
				/* translators: %s: chip name, e.g. Date. */
				esc_attr( sprintf( __( 'Move %s down', 'quickpostr' ), $label ) )
			);
		}
		echo '</ol>';

		printf(
			'<p class="description">%s</p>',
			esc_html__( 'The order of the chips above the composer. A chip only appears in the modes it supports, and a newly activated companion is added at the end.', 'quickpostr' )
		);
	}

	/**
	 * Render the full settings page.
	 */
	public function render_settings_page(): void {
		if ( ! current_user_can( 'manage_options' ) ) {
			return;
		}
		?>
		<div class="wrap">
			<h1><?php echo esc_html( get_admin_page_title() ); ?></h1>
			<form method="post" action="options.php">
				<?php
				settings_fields( 'quickpostr' );
				do_settings_sections( 'quickpostr' );
				submit_button();
				?>
			</form>

			<hr>
			<h2><?php esc_html_e( 'Companion Plugins', 'quickpostr' ); ?></h2>

			<?php
			foreach ( $this->companion_notices() as $notice ) {
				$this->render_companion_notice( $notice );
			}
			?>
		</div>
		<?php
	}

	/**
	 * One notice per companion plugin, describing its state.
	 *
	 * @return array<int, array{name: string, status: string, margin: string, message: string}> Messages are escaped HTML.
	 */
	private function companion_notices(): array {
		$geotagr = function_exists( 'geo_tagr_get_post_meta' )
			? array( 'success', esc_html__( 'Active. Users can tag a location on their posts from the composer.', 'quickpostr' ) )
			: array(
				'info',
				sprintf(
					/* translators: %s: link to GeoTagr releases page */
					esc_html__( 'Install and activate %s to let users tag a location on their posts directly from the composer.', 'quickpostr' ),
					'<a href="https://github.com/philhoyt/geotagr/releases/latest" target="_blank" rel="noopener noreferrer">' . esc_html__( 'GeoTagr', 'quickpostr' ) . '</a>'
				),
			);

		$bookmarks = class_exists( 'Better_Bookmarks' )
			? array( 'success', esc_html__( 'Active. The Link composer will display a rich preview card when users paste a URL.', 'quickpostr' ) )
			: array(
				'info',
				sprintf(
					/* translators: %s: link to Better Bookmarks releases page */
					esc_html__( 'Install and activate %s to display a rich Open Graph preview card when users paste a URL in the Link composer.', 'quickpostr' ),
					'<a href="https://github.com/philhoyt/BetterBookmarks/releases/latest" target="_blank" rel="noopener noreferrer">' . esc_html__( 'Better Bookmarks', 'quickpostr' ) . '</a>'
				),
			);

		if ( function_exists( 'videomuxr_is_configured' ) && videomuxr_is_configured() ) {
			$videomuxr = array( 'success', esc_html__( 'Active. Video uploads route through Mux for transcoding and CDN-hosted playback.', 'quickpostr' ) );
		} elseif ( function_exists( 'videomuxr_is_configured' ) ) {
			$videomuxr = array(
				'warning',
				sprintf(
					/* translators: %s: link to the VideoMuxr settings page */
					esc_html__( 'Active but not configured. Add your Mux API credentials in %s to route video uploads through Mux.', 'quickpostr' ),
					'<a href="' . esc_url( admin_url( 'options-general.php?page=videomuxr' ) ) . '">' . esc_html__( 'Settings → VideoMuxr', 'quickpostr' ) . '</a>'
				),
			);
		} else {
			$videomuxr = array(
				'info',
				sprintf(
					/* translators: %s: link to VideoMuxr releases page */
					esc_html__( 'Install and activate %s to route video uploads through Mux for transcoding and CDN-hosted playback.', 'quickpostr' ),
					'<a href="https://github.com/philhoyt/VideoMuxr/releases/latest" target="_blank" rel="noopener noreferrer">' . esc_html__( 'VideoMuxr', 'quickpostr' ) . '</a>'
				),
			);
		}

		return array(
			array(
				'name'    => __( 'GeoTagr', 'quickpostr' ),
				'status'  => $geotagr[0],
				'margin'  => '0 0 8px',
				'message' => $geotagr[1],
			),
			array(
				'name'    => __( 'Better Bookmarks', 'quickpostr' ),
				'status'  => $bookmarks[0],
				'margin'  => '0',
				'message' => $bookmarks[1],
			),
			array(
				'name'    => __( 'VideoMuxr', 'quickpostr' ),
				'status'  => $videomuxr[0],
				'margin'  => '8px 0 0',
				'message' => $videomuxr[1],
			),
		);
	}

	/**
	 * Print one companion-plugin notice.
	 *
	 * @param array{name: string, status: string, margin: string, message: string} $notice Notice; the message is escaped HTML.
	 */
	private function render_companion_notice( array $notice ): void {
		?>
			<div class="notice notice-<?php echo esc_attr( $notice['status'] ); ?> inline" style="margin:<?php echo esc_attr( $notice['margin'] ); ?>">
				<p>
					<strong><?php echo esc_html( $notice['name'] ); ?></strong>
					&mdash;
					<?php echo $notice['message']; // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- escaped when built in companion_notices(). ?>
				</p>
			</div>
		<?php
	}
}
