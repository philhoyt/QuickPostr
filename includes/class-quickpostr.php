<?php
/**
 * Core plugin class.
 *
 * @package QuickPostr
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Class QuickPostr
 *
 * Bootstraps all plugin subsystems.
 */
class QuickPostr {

	/**
	 * Option recording the plugin version whose one-time setup last ran.
	 * Autoloaded: it is a few bytes read on every request to decide whether
	 * maybe_upgrade() has work to do.
	 */
	const VERSION_OPTION = 'quickpostr_version';

	/**
	 * Post meta flag marking a post as written through the composer.
	 */
	const POST_FLAG_META = '_quickpostr_post';

	/**
	 * Post meta flag set when the author typed their own title.
	 */
	const CUSTOM_TITLE_META = '_quickpostr_custom_title';

	/**
	 * Private taxonomy recording where a post came from and its kind.
	 */
	const SOURCE_TAXONOMY = 'quickpostr_source';

	/**
	 * Source term for each post format the composer writes. Formats not
	 * listed (including none) are status posts.
	 */
	const FORMAT_TERMS = array(
		'image'   => 'photo',
		'link'    => 'link',
		'video'   => 'video',
		'gallery' => 'gallery',
	);

	/**
	 * Source term for every composer post, alongside its kind.
	 */
	const APP_TERM = 'app';

	/**
	 * Generated titles longer than this many characters are truncated.
	 * Mirrored by TITLE_MAX_CHARS in src/blocks/composer/useAutoTitle.js.
	 */
	const TITLE_MAX_CHARS = 55;

	/**
	 * A truncated title breaks at the last space only past this many
	 * characters; otherwise it is cut mid-word. Mirrored by TITLE_MIN_BREAK
	 * in src/blocks/composer/useAutoTitle.js.
	 */
	const TITLE_MIN_BREAK = 30;

	/**
	 * Initialise all subsystems.
	 */
	public function init(): void {
		( new QuickPostr_Settings() )->init();
		( new QuickPostr_Rest() )->init();
		( new QuickPostr_Manifest() )->init();
		( new QuickPostr_Privacy() )->init();
		( new QuickPostr_Extensions() )->init();

		add_action( 'init', array( $this, 'register_taxonomy' ) );
		add_action( 'init', array( $this, 'register_post_meta' ) );
		add_action( 'init', array( $this, 'register_block' ) );
		add_action( 'init', array( $this, 'register_block_patterns' ) );
		// After register_taxonomy (priority 10) so seeding can see the taxonomy.
		add_action( 'init', array( $this, 'maybe_upgrade' ), 20 );
		add_filter( 'block_categories_all', array( $this, 'register_block_category' ), 10, 1 );
		add_filter( 'render_block_core/gallery', array( $this, 'maybe_enqueue_slider_script' ), 10, 2 );
		add_filter( 'get_comments_number', array( $this, 'exclude_like_comments_from_count' ), 10, 2 );
		add_action( 'rest_after_insert_post', array( $this, 'assign_source_terms' ), 10, 2 );
		add_filter( 'the_title', array( $this, 'suppress_title' ), 10, 2 );
		add_filter( 'show_admin_bar', array( $this, 'maybe_suppress_admin_bar' ), 10, 1 );
		add_filter( 'wp_handle_upload', array( $this, 'maybe_strip_exif' ), 10, 1 );
		add_filter( 'wp_update_attachment_metadata', array( $this, 'fix_rotated_video_dimensions' ), 10, 2 );
		add_filter( 'render_block_core/video', array( $this, 'set_video_aspect_ratio_auto' ), 10, 1 );
	}

	/**
	 * Register all plugin blocks and their view scripts.
	 *
	 * View scripts are referenced by handle (not file:) in block.json so they
	 * must be registered here before register_block_type processes the metadata.
	 * All view scripts read their asset manifest for dependencies (including wp-i18n).
	 * The extensions registry has no strings, so it loads no translations.
	 */
	public function register_block(): void {
		// The registry must run before the composer and before every companion
		// script, so both list it as a dependency; see src/extensions/registry.js.
		$this->register_view_script( 'quickpostr-extensions', 'extensions/registry', array(), false );
		$this->register_view_script( 'quickpostr-composer-view', 'blocks/composer/view', array( 'quickpostr-extensions' ) );
		$this->register_view_script( 'quickpostr-post-actions-view', 'blocks/post-actions/view' );
		$this->register_view_script( 'quickpostr-share-post-view', 'blocks/share-post/view' );
		$this->register_view_script( 'quickpostr-like-post-view', 'blocks/like-post/view' );
		$this->register_view_script( 'quickpostr-gallery-slider-view', 'gallery-slider/view' );

		wp_register_style(
			'quickpostr-gallery-slider-style',
			QUICKPOSTR_URL . 'build/gallery-slider/style.css',
			array(),
			QUICKPOSTR_VERSION
		);

		register_block_type( QUICKPOSTR_PATH . 'build/blocks/composer/' );
		register_block_type( QUICKPOSTR_PATH . 'build/blocks/like-post/' );
		register_block_type( QUICKPOSTR_PATH . 'build/blocks/post-actions/' );
		register_block_type( QUICKPOSTR_PATH . 'build/blocks/share-post/' );

		register_block_style(
			'core/gallery',
			array(
				'name'  => 'quickpostr-slider',
				'label' => __( 'QuickPostr Slider', 'quickpostr' ),
			)
		);
	}

	/**
	 * Register a built script with the dependencies from its asset file.
	 *
	 * @param string $handle       Script handle.
	 * @param string $relative     Path under build/ without the extension.
	 * @param array  $extra_deps   Handles to load before the asset file's dependencies.
	 * @param bool   $translations Whether to load the script's JSON translations.
	 */
	private function register_view_script( string $handle, string $relative, array $extra_deps = array(), bool $translations = true ): void {
		$asset = $this->asset( $relative );

		wp_register_script(
			$handle,
			QUICKPOSTR_URL . 'build/' . $relative . '.js',
			array_merge( $extra_deps, $asset['dependencies'] ),
			$asset['version'],
			array(
				'in_footer' => true,
				'strategy'  => 'defer',
			)
		);

		if ( $translations ) {
			wp_set_script_translations( $handle, 'quickpostr' );
		}
	}

	/**
	 * Read a built script's asset file, or a fallback before the first build.
	 *
	 * @param string $relative Path under build/ without the extension.
	 * @return array{dependencies: array, version: string}
	 */
	private function asset( string $relative ): array {
		$file = QUICKPOSTR_PATH . 'build/' . $relative . '.asset.php';

		return file_exists( $file )
			? require $file
			: array(
				'dependencies' => array(),
				'version'      => QUICKPOSTR_VERSION,
			);
	}

	/**
	 * Enqueue the gallery slider script and style when a core/gallery block with
	 * the QuickPostr Slider style is rendered. block.json viewScript only fires
	 * for blocks registered by this plugin, so core/gallery needs this filter.
	 *
	 * @param string $block_content Rendered block HTML — returned unchanged.
	 * @param array  $block         Block data including attrs.
	 * @return string
	 */
	public function maybe_enqueue_slider_script( string $block_content, array $block ): string {
		$class_name = $block['attrs']['className'] ?? '';
		if ( str_contains( $class_name, 'is-style-quickpostr-slider' ) ) {
			wp_enqueue_script( 'quickpostr-gallery-slider-view' );
			wp_enqueue_style( 'quickpostr-gallery-slider-style' );
		}
		return $block_content;
	}

	/**
	 * Register the QuickPostr block inserter category.
	 *
	 * @param array $categories Existing block categories.
	 * @return array
	 */
	public function register_block_category( array $categories ): array {
		return array_merge(
			array(
				array(
					'slug'  => 'quickpostr',
					'title' => __( 'QuickPostr', 'quickpostr' ),
					'icon'  => null,
				),
			),
			$categories
		);
	}

	/**
	 * Register block patterns and the QuickPostr pattern category.
	 */
	public function register_block_patterns(): void {
		register_block_pattern_category(
			'quickpostr',
			array( 'label' => __( 'QuickPostr', 'quickpostr' ) )
		);

		// Plugins get no automatic patterns/ registration -- that is block-theme
		// only -- so the markup is require'd and registered explicitly.
		$quickpostr_has_geo = function_exists( 'geo_tagr_get_post_meta' );
		$quickpostr_pattern = require QUICKPOSTR_PATH . 'patterns/post-feed.php';

		register_block_pattern(
			'quickpostr/post-feed',
			array(
				'title'         => __( 'Composer with post feed', 'quickpostr' ),
				'description'   => __( 'The QuickPostr composer above a Query Loop of posts, each showing the author avatar, date, actions menu, content, and like and share buttons.', 'quickpostr' ),
				'categories'    => array( 'quickpostr' ),
				'keywords'      => array( 'composer', 'feed', 'timeline', 'social', 'query' ),
				'viewportWidth' => 900,
				'content'       => $quickpostr_pattern,
			)
		);
	}

	/**
	 * Register the _quickpostr_post meta key so the REST API can write it.
	 * The value is the signal that triggers taxonomy term assignment in
	 * assign_source_terms() — without this, WP silently drops the meta
	 * from the REST payload and no terms are ever assigned.
	 */
	public function register_post_meta(): void {
		register_post_meta(
			'post',
			self::POST_FLAG_META,
			array(
				'type'              => 'string',
				'single'            => true,
				'default'           => '',
				'show_in_rest'      => true,
				// The key is a flag: anything truthy is stored as the canonical
				// '1' that get_draft()'s meta_query matches on.
				'sanitize_callback' => static function ( $value ): string {
					return '' === (string) $value || '0' === (string) $value ? '' : '1';
				},
				'auth_callback'     => array( $this, 'can_flag_post' ),
			)
		);
	}

	/**
	 * Run one-time setup whenever the stored version differs from the code.
	 *
	 * Activation hooks do not fire on plugin updates — Plugin_Upgrader
	 * reactivates silently — so anything that used to live only in
	 * quickpostr_activate() never ran on a site updated in place. This covers
	 * both paths: activation clears the option, and every version bump changes
	 * it. One autoloaded option read per request is the whole cost.
	 */
	public function maybe_upgrade(): void {
		if ( get_option( self::VERSION_OPTION ) === QUICKPOSTR_VERSION ) {
			return;
		}

		$this->seed_terms();
		( new QuickPostr_Manifest() )->schedule_cleanup();

		update_option( self::VERSION_OPTION, QUICKPOSTR_VERSION, true );
	}

	/**
	 * Whether the current user may set the composer flag on this post.
	 *
	 * @param bool   $allowed   Whether the user can add the meta, as filtered so far.
	 * @param string $meta_key  The meta key.
	 * @param int    $object_id The post ID.
	 * @return bool
	 */
	public function can_flag_post( $allowed, $meta_key, $object_id ): bool {
		return current_user_can( 'edit_post', (int) $object_id );
	}

	/**
	 * Register the private quickpostr_source taxonomy.
	 */
	public function register_taxonomy(): void {
		register_taxonomy(
			self::SOURCE_TAXONOMY,
			'post',
			array(
				'label'              => __( 'QuickPostr Source', 'quickpostr' ),
				'public'             => false,
				'publicly_queryable' => false,
				'show_ui'            => false,
				'show_in_menu'       => false,
				'show_in_nav_menus'  => false,
				'show_in_rest'       => false,
				'show_tagcloud'      => false,
				'show_admin_column'  => false,
				'hierarchical'       => false,
				'rewrite'            => false,
			)
		);
	}

	/**
	 * Ensure the required taxonomy terms exist.
	 *
	 * Runs from maybe_upgrade() — once per version, not once per request. The
	 * taxonomy must already be registered when this is called.
	 */
	public function seed_terms(): void {
		$terms = array_merge( array( self::APP_TERM, 'status' ), array_values( self::FORMAT_TERMS ) );
		foreach ( $terms as $slug ) {
			if ( ! term_exists( $slug, self::SOURCE_TAXONOMY ) ) {
				wp_insert_term( $slug, self::SOURCE_TAXONOMY, array( 'slug' => $slug ) );
			}
		}
	}

	/**
	 * Assign quickpostr_source terms after a post is created via the REST API.
	 * Also generates and sets the authoritative post title server-side.
	 * Triggered only when the _quickpostr_post meta flag is present.
	 *
	 * @param \WP_Post         $post    The inserted post.
	 * @param \WP_REST_Request $request The REST request.
	 */
	public function assign_source_terms( \WP_Post $post, \WP_REST_Request $request ): void {
		if ( ! get_post_meta( $post->ID, self::POST_FLAG_META, true ) ) {
			return;
		}

		$format_term = self::FORMAT_TERMS[ (string) get_post_format( $post->ID ) ] ?? 'status';

		wp_set_object_terms( $post->ID, array( self::APP_TERM, $format_term ), self::SOURCE_TAXONOMY );

		$this->apply_title( $post, $request, $format_term );
	}

	/**
	 * Keep a title the author typed, or generate one.
	 *
	 * @param \WP_Post         $post        The inserted post.
	 * @param \WP_REST_Request $request     The REST request.
	 * @param string           $format_term The post's source term (status, photo, …).
	 */
	private function apply_title( \WP_Post $post, \WP_REST_Request $request, string $format_term ): void {
		// A title the user actually typed wins. Read it from the request rather
		// than from $post->post_title: this hook also runs on updates, and the
		// composer's auto-saved draft already carries a PHP-generated title by
		// then, which would otherwise look like a user's choice.
		$requested_title = $request->get_param( 'title' );
		if ( is_array( $requested_title ) ) {
			$requested_title = $requested_title['raw'] ?? '';
		}
		$requested_title = trim( wp_strip_all_tags( (string) $requested_title ) );

		if ( '' !== $requested_title ) {
			// Flagged so suppress_title() knows to leave this one visible.
			update_post_meta( $post->ID, self::CUSTOM_TITLE_META, '1' );
			return;
		}

		delete_post_meta( $post->ID, self::CUSTOM_TITLE_META );

		// Otherwise generate the authoritative title. The composer sends an
		// empty title in that case — PHP owns the canonical value.
		$date      = wp_date( self::title_date_format(), strtotime( $post->post_date ) );
		$generated = $this->generate_title( $post->post_content, $format_term, $date );

		/**
		 * Filters the title QuickPostr generates for a composer post.
		 *
		 * Not applied to a title the author typed. Extension save callbacks
		 * have already run, so a companion can build the title from what it
		 * just saved ("Watched Severance S1E3"). An empty or non-string
		 * result falls back to the generated title.
		 *
		 * @since 0.23.0
		 *
		 * @param string           $generated   The generated title.
		 * @param \WP_Post         $post        The post.
		 * @param \WP_REST_Request $request     The REST request.
		 * @param string           $format_term The post's source term (status, photo, …).
		 */
		$filtered = apply_filters( 'quickpostr_generated_title', $generated, $post, $request, $format_term );
		$title    = self::usable_title( $filtered, $generated );

		if ( $title ) {
			wp_update_post(
				array(
					'ID'         => $post->ID,
					'post_title' => $title,
				)
			);
		}
	}

	/**
	 * A filtered title when it is usable, otherwise the fallback.
	 *
	 * A filter can return anything, whatever its docblock promises.
	 *
	 * @param mixed  $candidate What the quickpostr_generated_title filter returned.
	 * @param string $fallback  The title QuickPostr generated.
	 * @return string
	 */
	private static function usable_title( mixed $candidate, string $fallback ): string {
		$candidate = is_string( $candidate ) ? trim( wp_strip_all_tags( $candidate ) ) : '';

		return '' !== $candidate ? $candidate : $fallback;
	}

	/**
	 * Translated label for each source term, used for titles of posts with
	 * no text.
	 *
	 * @return array<string, string> Source term => label.
	 */
	private static function format_labels(): array {
		return array(
			'status'  => __( 'Status', 'quickpostr' ),
			'photo'   => __( 'Photo', 'quickpostr' ),
			'link'    => __( 'Link', 'quickpostr' ),
			'video'   => __( 'Video', 'quickpostr' ),
			'gallery' => __( 'Gallery', 'quickpostr' ),
		);
	}

	/**
	 * PHP date format of the date in a generated title. The composer formats
	 * its title preview with the same string, via render.php.
	 *
	 * @return string
	 */
	public static function title_date_format(): string {
		/* translators: PHP date format for the date in an auto-generated post title, see https://www.php.net/manual/datetime.format.php */
		return _x( 'M j, Y', 'auto title date format', 'quickpostr' );
	}

	/**
	 * Generate a title from post content.
	 *
	 * Mirrors the JS generateTitle() function in useAutoTitle.js — this is the
	 * authoritative server-side version. The JS copy is preview-only.
	 *
	 * @param string $content Raw post content (may contain HTML).
	 * @param string $format  'status' or 'photo'.
	 * @param string $date    Human-readable date string used as a fallback label.
	 * @return string
	 */
	public function generate_title( string $content, string $format, string $date = '' ): string {
		$source = trim( preg_replace( '/\s+/', ' ', wp_strip_all_tags( $content ) ) );

		if ( empty( $source ) ) {
			$labels = self::format_labels();
			$label  = $labels[ $format ] ?? $labels['status'];
			return sprintf(
				/* translators: 1: post kind (Status, Photo, …), 2: date. Title of a post with no text. */
				__( '%1$s — %2$s', 'quickpostr' ),
				$label,
				$date ? $date : wp_date( self::title_date_format() )
			);
		}

		if ( mb_strlen( $source ) <= self::TITLE_MAX_CHARS ) {
			return $source;
		}

		$truncated  = mb_substr( $source, 0, self::TITLE_MAX_CHARS );
		$last_space = mb_strrpos( $truncated, ' ' );

		return ( $last_space > self::TITLE_MIN_BREAK
			? mb_substr( $truncated, 0, $last_space )
			: $truncated
		) . '…';
	}

	/**
	 * Suppress the title on the front-end for posts created by QuickPostr.
	 * Deliberately skipped in admin and REST contexts so ActivityPub
	 * and admin list views receive the real stored title.
	 *
	 * A title the user typed in the composer is always shown: hiding it would
	 * make the field pointless, since the whole reason to type one is to have
	 * it appear. Only auto-generated titles are suppressed.
	 *
	 * @param string $title   The post title.
	 * @param int    $post_id The post ID.
	 * @return string
	 */
	public function suppress_title( string $title, int $post_id ): string {
		if ( is_admin() || ( defined( 'REST_REQUEST' ) && REST_REQUEST ) ) {
			return $title;
		}
		if ( get_post_meta( $post_id, self::CUSTOM_TITLE_META, true ) ) {
			return $title;
		}
		if ( has_term( self::APP_TERM, self::SOURCE_TAXONOMY, $post_id ) ) {
			return '';
		}
		return $title;
	}

	/**
	 * Suppress the WordPress admin bar based on the hide_admin_bar and
	 * hide_admin_bar_admins settings.
	 *
	 * @param bool $show Whether to show the admin bar.
	 * @return bool
	 */
	public function maybe_suppress_admin_bar( bool $show ): bool {
		if ( ! $show ) {
			return $show;
		}
		$settings = QuickPostr_Settings::get();
		if ( current_user_can( 'manage_options' ) ) {
			return ! empty( $settings['hide_admin_bar_admins'] ) ? false : $show;
		}
		if ( ! empty( $settings['hide_admin_bar'] ) ) {
			return false;
		}
		return $show;
	}

	/**
	 * Strip EXIF/XMP metadata from uploaded images when the setting is enabled.
	 *
	 * Covers JPEG, PNG and WebP — all three can carry GPS coordinates, and the
	 * PWA share target accepts any image/* a phone offers. Calls autoOrient()
	 * before stripImage() so that the EXIF orientation is baked into the pixel
	 * data before the tag is removed. Without this step, stripping the
	 * orientation tag leaves the pixels in the camera's raw orientation,
	 * causing images to appear rotated on display.
	 *
	 * Fails silently so uploads are never blocked if stripping is unavailable.
	 *
	 * @param array $upload Upload data from wp_handle_upload.
	 * @return array Unmodified upload data (file is modified in place).
	 */
	public function maybe_strip_exif( array $upload ): array {
		$settings = QuickPostr_Settings::get();
		if ( empty( $settings['strip_exif'] ) ) {
			return $upload;
		}

		$file = $upload['file'] ?? '';
		$type = $upload['type'] ?? '';

		if ( ! $file || ! in_array( $type, array( 'image/jpeg', 'image/png', 'image/webp' ), true ) ) {
			return $upload;
		}

		if ( ! class_exists( 'Imagick' ) ) {
			return $upload;
		}

		try {
			$image = new Imagick( $file );
			$image->autoOrient();
			$image->stripImage();
			$image->writeImage( $file );
			$image->destroy();
		} catch ( Exception $e ) { // phpcs:ignore Generic.CodeAnalysis.EmptyStatement.DetectedCatch
			// Fail silently — better to keep metadata than break the upload.
		}

		return $upload;
	}

	/**
	 * Correct stored video dimensions when the attachment has rotation metadata.
	 *
	 * Phone videos are stored in landscape orientation (e.g. 2336×1080) with a
	 * Display Matrix that tells players to rotate the frame 90° or 270° before
	 * displaying. WordPress reads the raw stream dimensions via getID3 and ignores
	 * the rotation, so the wp:video block renders the wrong aspect-ratio. Swapping
	 * width and height for 90°/270° rotations fixes the stored metadata so the
	 * block sets the correct CSS aspect-ratio on the front end.
	 *
	 * @param array $metadata      Attachment metadata.
	 * @param int   $attachment_id Attachment post ID.
	 * @return array
	 */
	public function fix_rotated_video_dimensions( array $metadata, int $attachment_id ): array {
		$mime_type = get_post_mime_type( $attachment_id );
		if ( ! $mime_type || ! str_starts_with( $mime_type, 'video/' ) ) {
			return $metadata;
		}

		$rotate = isset( $metadata['rotate'] ) ? (int) $metadata['rotate'] : 0;

		// If not already in metadata, ask WordPress to read it from the file.
		if ( 0 === $rotate ) {
			$file = get_attached_file( $attachment_id );
			if ( $file && file_exists( $file ) ) {
				$video_meta = wp_read_video_metadata( $file );
				if ( is_array( $video_meta ) && isset( $video_meta['rotate'] ) ) {
					$rotate = (int) $video_meta['rotate'];
				}
			}
		}

		// Normalise to 0–359 so we handle -90, 270, -270, etc. uniformly.
		$rotate = ( ( $rotate % 360 ) + 360 ) % 360;

		if ( ( 90 === $rotate || 270 === $rotate ) && isset( $metadata['width'], $metadata['height'] ) ) {
			[ $metadata['width'], $metadata['height'] ] = [ $metadata['height'], $metadata['width'] ];
		}

		return $metadata;
	}

	/**
	 * Replace the pixel aspect-ratio WordPress inlines on wp:video figures with
	 * "auto" so the browser derives the ratio from the video's natural dimensions,
	 * including any rotation matrix embedded in the file.
	 *
	 * @param string $block_content Rendered block HTML.
	 * @return string
	 */
	public function set_video_aspect_ratio_auto( string $block_content ): string {
		return preg_replace(
			'/(\baspect-ratio\s*:\s*)\d+\s*\/\s*\d+/',
			'${1}auto',
			$block_content
		) ?? $block_content;
	}

	/**
	 * Subtract quickpostr_like comments from the displayed comment count.
	 *
	 * WordPress includes all approved comments of any type in the post's
	 * comment_count column. This filter corrects the visible count so like-comments
	 * are never shown as regular comments.
	 *
	 * @param int|string $count   The comment count.
	 * @param int        $post_id The post ID.
	 * @return int
	 */
	public function exclude_like_comments_from_count( int|string $count, int $post_id ): int {
		// No comments means no likes: skip the like-count read, and with it
		// the backfill write for posts that predate the cached count.
		if ( (int) $count <= 0 ) {
			return 0;
		}

		$rest = new QuickPostr_Rest();
		return max( 0, (int) $count - $rest->get_like_count( $post_id ) );
	}
}
