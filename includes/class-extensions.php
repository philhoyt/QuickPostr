<?php // phpcs:ignore WordPress.Files.FileName.InvalidClassFileName -- short name intentional; class is QuickPostr_Extensions.
/**
 * Companion extension registry.
 *
 * A companion plugin registers an extension once in PHP (here) and once in
 * JS (window.quickpostr.registerExtension). The PHP side owns the REST
 * contract: every registered extension becomes one property of a single
 * write-only field, quickpostr_ext, on the core post resource, and its
 * save_callback runs with the validated value after the post is inserted.
 *
 * Validation happens in core's argument layer, not here: additional-field
 * schemas are merged into the posts controller's item schema, so a value that
 * fails its extension's schema, or carries an unregistered key, is rejected
 * with rest_invalid_param before any post exists. update_ext_field() trusts
 * that layer and is not a public entry point.
 *
 * @package QuickPostr
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Class QuickPostr_Extensions
 */
class QuickPostr_Extensions {

	/**
	 * The write-only REST field every extension value travels in.
	 */
	const FIELD = 'quickpostr_ext';

	/**
	 * Version the registration API appeared in, for _doing_it_wrong().
	 */
	const SINCE = '0.21.0';

	/**
	 * Names a companion may not take: they are built-in chips with their own
	 * REST parameters, not extensions.
	 */
	const RESERVED = array( 'title', 'date' );

	/**
	 * Registered extensions, keyed by name, in registration order.
	 *
	 * @var array<string, array>
	 */
	private static array $extensions = array();

	/**
	 * Values whose save_callback completed, keyed by post ID then extension
	 * name. Filled by update_ext_field() and drained by fire_post_saved() in
	 * the same request, so the action can tell saved values from attempted ones.
	 *
	 * @var array<int, array<string, mixed>>
	 */
	private static array $saved = array();

	/**
	 * Register hooks.
	 */
	public function init(): void {
		// Priority 20: after post types and taxonomies (priority 10), so a
		// companion's config callback can see its own terms.
		add_action( 'init', array( $this, 'fire_registration' ), 20 );
		// Priority 5: the first-party geo fallback claims its name before any
		// companion's callback runs on the default priority. It steps aside
		// for a GeoTagr that registers geo itself.
		add_action( 'quickpostr_register_extensions', array( $this, 'register_geo' ), 5 );
		add_action( 'rest_api_init', array( $this, 'register_field' ) );
		add_filter( 'rest_pre_insert_post', array( $this, 'permit_standalone_post' ), 10, 2 );
		// Priority 5: the permit is spent before anything else that runs on
		// this hook can insert a post of its own.
		add_action( 'rest_after_insert_post', array( self::class, 'revoke_empty_permit' ), 5, 0 );
		// Priority 20: after QuickPostr::assign_source_terms() has set the
		// title and source terms, so listeners see the finished post.
		add_action( 'rest_after_insert_post', array( $this, 'fire_post_saved' ), 20, 3 );
	}

	/**
	 * Give companions their moment to register.
	 */
	public function fire_registration(): void {
		/**
		 * Fires when companion plugins should register composer extensions.
		 *
		 * Call quickpostr_register_extension() from a callback on this action.
		 *
		 * @since 0.21.0
		 */
		do_action( 'quickpostr_register_extensions' );
	}

	/**
	 * Register location as a first-party extension for an older GeoTagr.
	 *
	 * GeoTagr 0.11.0 and later register the geo extension themselves, with
	 * their own chip script and save callback, and announce it through
	 * geo_tagr_registers_quickpostr_extension(). This fallback exists for
	 * GeoTagr versions before that: the chip ships inside the composer bundle,
	 * hence the composer's own script handle, and the value shape and the meta
	 * write are the legacy quickpostr_geo field's, so a post tagged through
	 * either path ends up identical.
	 */
	public function register_geo(): void {
		if ( ! function_exists( 'geo_tagr_get_post_meta' ) || self::geotagr_registers_itself() ) {
			return;
		}

		self::register(
			'geo',
			array(
				'script'        => 'quickpostr-composer-view',
				'schema'        => QuickPostr_Rest::geo_schema(),
				'save_callback' => array( new QuickPostr_Rest(), 'update_geo_field' ),
			)
		);
	}

	/**
	 * Whether the active GeoTagr provides the geo extension itself.
	 *
	 * GeoTagr 0.11.0 defines geo_tagr_registers_quickpostr_extension(); it
	 * returns false when a site has turned that off, so the fallback here
	 * steps back in.
	 *
	 * @return bool
	 */
	public static function geotagr_registers_itself(): bool {
		return function_exists( 'geo_tagr_registers_quickpostr_extension' ) && geo_tagr_registers_quickpostr_extension();
	}

	/**
	 * Register an extension.
	 *
	 * @param string $name Extension name, [a-z0-9-]+. Also the key in quickpostr_ext.
	 * @param array  $args {
	 *     Extension definition.
	 *
	 *     @type string        $script        Registered script handle to enqueue with the composer. Required.
	 *     @type string        $style         Registered style handle to enqueue with the composer. Optional.
	 *     @type array         $schema        JSON Schema for this extension's value; must set 'type'. Required.
	 *     @type callable      $save_callback Called as ( mixed $value, WP_Post $post ) after the post is inserted. Required.
	 *     @type callable|null $config        Returns an array for quickpostrConfig.extensions[ $name ]. Optional.
	 *     @type bool          $standalone    Whether a value alone makes a post worth saving, so a status
	 *                                        may be posted with no text. Optional, default false. Since 0.23.0.
	 *     @type string        $label         Name shown for the chip under Settings > QuickPostr > Chip Order.
	 *                                        Optional; the extension name is used when absent. Since 0.24.0.
	 * }
	 * @return bool False, with a _doing_it_wrong() notice, when the definition is rejected.
	 */
	public static function register( string $name, array $args ): bool {
		$problem = self::validate( $name, $args );
		if ( null !== $problem ) {
			_doing_it_wrong(
				'quickpostr_register_extension',
				esc_html(
					sprintf(
						/* translators: 1: extension name, 2: why the definition was rejected. */
						__( '%1$s: %2$s', 'quickpostr' ),
						$name,
						$problem
					)
				),
				esc_html( self::SINCE )
			);
			return false;
		}

		self::$extensions[ $name ] = array(
			'script'        => (string) $args['script'],
			'style'         => isset( $args['style'] ) ? (string) $args['style'] : '',
			'schema'        => $args['schema'],
			'save_callback' => $args['save_callback'],
			'config'        => $args['config'] ?? null,
			'standalone'    => $args['standalone'] ?? false,
			'label'         => isset( $args['label'] ) && is_string( $args['label'] ) ? $args['label'] : '',
		);

		return true;
	}

	/**
	 * Explain why a definition is unusable, or return null when it is fine.
	 *
	 * @param string $name Extension name.
	 * @param array  $args Extension definition.
	 * @return string|null
	 */
	private static function validate( string $name, array $args ): ?string {
		if ( ! preg_match( '/^[a-z0-9-]+$/', $name ) ) {
			return __( 'the name must match [a-z0-9-]+', 'quickpostr' );
		}
		if ( in_array( $name, self::RESERVED, true ) ) {
			return __( 'the name is reserved for a built-in chip', 'quickpostr' );
		}
		if ( isset( self::$extensions[ $name ] ) ) {
			return __( 'an extension with this name is already registered', 'quickpostr' );
		}
		if ( empty( $args['script'] ) || ! is_string( $args['script'] ) ) {
			return __( 'script must be a registered script handle', 'quickpostr' );
		}
		if ( ! isset( $args['schema'] ) || ! is_array( $args['schema'] ) || empty( $args['schema']['type'] ) ) {
			return __( 'schema must be a JSON Schema array with a type', 'quickpostr' );
		}
		if ( ! isset( $args['save_callback'] ) || ! is_callable( $args['save_callback'] ) ) {
			return __( 'save_callback must be callable', 'quickpostr' );
		}
		if ( isset( $args['config'] ) && ! is_callable( $args['config'] ) ) {
			return __( 'config must be callable when given', 'quickpostr' );
		}
		if ( isset( $args['standalone'] ) && ! is_bool( $args['standalone'] ) ) {
			return __( 'standalone must be true or false when given', 'quickpostr' );
		}
		return null;
	}

	/**
	 * Every registered extension, keyed by name.
	 *
	 * @return array<string, array>
	 */
	public static function all(): array {
		return self::$extensions;
	}

	/**
	 * Forget every registration. For tests.
	 */
	public static function reset(): void {
		self::$extensions = array();
		self::$saved      = array();
	}

	/**
	 * The quickpostr_ext field schema: one property per extension, nothing else.
	 *
	 * The additionalProperties => false entry is what rejects an unregistered key, and
	 * context => array() keeps the field out of every response.
	 *
	 * @return array
	 */
	public static function compose_schema(): array {
		$properties = array();
		foreach ( self::$extensions as $name => $extension ) {
			$properties[ $name ] = $extension['schema'];
		}

		return array(
			'description'          => __( 'Values for registered QuickPostr composer extensions, keyed by extension name. Write-only.', 'quickpostr' ),
			'type'                 => 'object',
			'context'              => array(),
			'properties'           => $properties,
			'additionalProperties' => false,
		);
	}

	/**
	 * Register the quickpostr_ext field when there is something to carry.
	 *
	 * Skipped with an empty registry so a site without companions keeps the
	 * exact REST surface it had before extensions existed.
	 */
	public function register_field(): void {
		if ( empty( self::$extensions ) ) {
			return;
		}

		register_rest_field(
			'post',
			self::FIELD,
			array(
				'get_callback'    => null,
				'update_callback' => array( $this, 'update_ext_field' ),
				'schema'          => self::compose_schema(),
			)
		);
	}

	/**
	 * Let a post with no title, content or excerpt through when it carries a
	 * standalone extension's value.
	 *
	 * Core refuses such a post in wp_insert_post(), and it does so before any
	 * save_callback has run, so the decision has to be made from the request:
	 * a standalone extension declares that its value is a post in its own
	 * right (a film logged with no comment). The key being present is enough.
	 * Core has already validated the value against the extension's schema,
	 * and whether the post is in fact empty is left to core, which only asks
	 * the filter when it is. Runs for updates too, because publishing the
	 * status composer's autosaved draft is an update.
	 *
	 * @param \stdClass        $prepared_post The post about to be written.
	 * @param \WP_REST_Request $request       The REST request.
	 * @return \stdClass The post, unchanged.
	 */
	public function permit_standalone_post( $prepared_post, $request ) {
		// A permit left by an earlier write in this request (a batch, or an
		// insert that failed before core reached the check) must not carry over.
		self::revoke_empty_permit();

		$values = $request->get_param( self::FIELD );
		if ( is_array( $values ) && self::carries_standalone( $values ) ) {
			add_filter( 'wp_insert_post_empty_content', array( self::class, 'allow_empty_post' ), 10, 2 );
		}

		return $prepared_post;
	}

	/**
	 * Whether the submitted values include a standalone extension's key.
	 *
	 * @param array $values The quickpostr_ext object.
	 * @return bool
	 */
	private static function carries_standalone( array $values ): bool {
		foreach ( self::$extensions as $name => $extension ) {
			if ( $extension['standalone'] && array_key_exists( $name, $values ) ) {
				return true;
			}
		}
		return false;
	}

	/**
	 * One-shot answer to wp_insert_post_empty_content for the permitted post.
	 *
	 * Only a `post` uses the permit up: an insert of another type made in
	 * between keeps core's answer and leaves the permit in place.
	 *
	 * @param bool  $maybe_empty Whether core considers the post empty.
	 * @param array $postarr     The post data.
	 * @return bool
	 */
	public static function allow_empty_post( $maybe_empty, $postarr ) {
		if ( 'post' !== ( $postarr['post_type'] ?? '' ) ) {
			return $maybe_empty;
		}

		self::revoke_empty_permit();
		return false;
	}

	/**
	 * Withdraw the empty-post permit, used or not.
	 */
	public static function revoke_empty_permit(): void {
		remove_filter( 'wp_insert_post_empty_content', array( self::class, 'allow_empty_post' ), 10 );
	}

	/**
	 * Hand each extension its value.
	 *
	 * Runs after wp_insert_post() has committed, so nothing here may fail the
	 * request: that would leave the caller with a phantom post. A callback that
	 * throws or returns a WP_Error is logged, skipped, and left out of the
	 * values quickpostr_post_saved reports as saved; the other callbacks still
	 * run. Core has validated and type-coerced the value by the time it gets
	 * here, but callbacks sanitize their own nested values all the same.
	 *
	 * @param mixed    $value The submitted quickpostr_ext object.
	 * @param \WP_Post $post  The post being created or updated.
	 * @return void
	 */
	public function update_ext_field( mixed $value, \WP_Post $post ): void {
		if ( ! is_array( $value ) ) {
			return;
		}

		if ( ! current_user_can( 'edit_post', $post->ID ) ) {
			return;
		}

		foreach ( self::$extensions as $name => $extension ) {
			if ( ! array_key_exists( $name, $value ) ) {
				continue;
			}

			if ( $this->run_save_callback( $name, $extension['save_callback'], $value[ $name ], $post ) ) {
				self::$saved[ $post->ID ][ $name ] = $value[ $name ];
			}
		}
	}

	/**
	 * Call one save_callback, reporting whether it completed.
	 *
	 * @param string   $name     Extension name, for the log line.
	 * @param callable $callback The extension's save_callback.
	 * @param mixed    $value    This extension's validated value.
	 * @param \WP_Post $post     The post.
	 * @return bool True when the callback neither threw nor returned a WP_Error.
	 */
	private function run_save_callback( string $name, callable $callback, mixed $value, \WP_Post $post ): bool {
		try {
			$result = call_user_func( $callback, $value, $post );
		} catch ( \Throwable $e ) {
			self::log( sprintf( 'extension "%s" save_callback threw: %s', $name, $e->getMessage() ) );
			return false;
		}

		if ( is_wp_error( $result ) ) {
			self::log( sprintf( 'extension "%s" save_callback returned an error: %s', $name, $result->get_error_message() ) );
			return false;
		}

		return true;
	}

	/**
	 * Announce a composer post write to companions.
	 *
	 * The _quickpostr_post flag marks the post, not the request, so this fires
	 * for the status composer's draft autosave and for later editor saves made
	 * through REST as well as for the publish itself. Listeners that only care
	 * about publishing check $post->post_status and whether $saved is empty.
	 *
	 * @param \WP_Post         $post     The inserted or updated post.
	 * @param \WP_REST_Request $request  The REST request.
	 * @param bool             $creating True on insert, false on update.
	 * @return void
	 */
	public function fire_post_saved( \WP_Post $post, \WP_REST_Request $request, bool $creating ): void {
		if ( ! get_post_meta( $post->ID, QuickPostr::POST_FLAG_META, true ) ) {
			return;
		}

		$saved = self::$saved[ $post->ID ] ?? array();
		unset( self::$saved[ $post->ID ] );

		/**
		 * Fires after a QuickPostr composer post is created or updated through REST.
		 *
		 * @since 0.21.0
		 *
		 * @param \WP_Post         $post     The post.
		 * @param array            $saved    Extension values whose save_callback completed, keyed by name.
		 * @param \WP_REST_Request $request  The REST request.
		 * @param bool             $creating True on insert, false on update.
		 */
		do_action( 'quickpostr_post_saved', $post, $saved, $request, $creating );
	}

	/**
	 * Enqueue every extension's script and style alongside the composer.
	 *
	 * A handle nobody registered is skipped and logged rather than enqueued:
	 * the PHP side of that extension still works, its chip just never appears.
	 */
	public function enqueue_assets(): void {
		foreach ( self::$extensions as $name => $extension ) {
			if ( wp_script_is( $extension['script'], 'registered' ) ) {
				wp_enqueue_script( $extension['script'] );
			} else {
				self::log( sprintf( 'extension "%s" names an unregistered script handle "%s"', $name, $extension['script'] ) );
			}

			if ( '' === $extension['style'] ) {
				continue;
			}
			if ( wp_style_is( $extension['style'], 'registered' ) ) {
				wp_enqueue_style( $extension['style'] );
			} else {
				self::log( sprintf( 'extension "%s" names an unregistered style handle "%s"', $name, $extension['style'] ) );
			}
		}
	}

	/**
	 * Per-extension config for quickpostrConfig.extensions.
	 *
	 * Every registered name is present, so the JS side can tell a registered
	 * extension with no config from one PHP never heard of. A config callback
	 * that throws or returns a non-array yields an empty array; one broken
	 * companion must not take the page down.
	 *
	 * @return array<string, array>
	 */
	public function config_for_js(): array {
		$config = array();
		foreach ( self::$extensions as $name => $extension ) {
			$config[ $name ] = $this->config_for( $name, $extension['config'] );
		}
		return $config;
	}

	/**
	 * Run one config callback defensively.
	 *
	 * @param string        $name     Extension name, for the log line.
	 * @param callable|null $callback The extension's config callback.
	 * @return array
	 */
	private function config_for( string $name, ?callable $callback ): array {
		if ( null === $callback ) {
			return array();
		}

		try {
			$result = call_user_func( $callback );
		} catch ( \Throwable $e ) {
			self::log( sprintf( 'extension "%s" config callback threw: %s', $name, $e->getMessage() ) );
			return array();
		}

		return is_array( $result ) ? $result : array();
	}

	/**
	 * Record a companion problem where a developer will see it.
	 *
	 * @param string $message What went wrong.
	 */
	private static function log( string $message ): void {
		if ( defined( 'WP_DEBUG' ) && WP_DEBUG ) {
			// phpcs:ignore WordPress.PHP.DevelopmentFunctions.error_log_error_log -- Companion failures are swallowed by design; the log is the only place they surface.
			error_log( 'QuickPostr: ' . $message );
		}
	}
}
