<?php
/**
 * Integration coverage for the quickpostr_ext field and the companion actions.
 *
 * The property under test is the contract EXTENSIONS.md promises a
 * companion: a value that passes its schema reaches save_callback with the
 * post, one that fails never creates a post, a broken callback hurts only
 * itself, and quickpostr_post_saved reports what was actually saved.
 *
 * @package QuickPostr
 */

namespace QuickPostr\Tests\Integration;

use QuickPostr_Extensions;
use WP_Error;
use WP_Post;
use WP_REST_Request;

/**
 * The quickpostr_ext field end to end through /wp/v2/posts.
 */
final class ExtensionsFieldTest extends QuickPostrTestCase {

	/**
	 * Every ( name, value, post ID ) a fixture save_callback received.
	 *
	 * @var array<int, array{0: string, 1: mixed, 2: int}>
	 */
	private static array $calls = array();

	/**
	 * How the "flaky" fixture misbehaves: 'ok', 'throw' or 'error'.
	 *
	 * @var string
	 */
	private static string $flaky = 'ok';

	/**
	 * Every quickpostr_post_saved firing: ( post ID, saved, creating ).
	 *
	 * @var array<int, array{0: int, 1: array, 2: bool}>
	 */
	private array $fired = array();

	private int $author_id;

	public function set_up(): void {
		// The registry is static and the field schema is composed on
		// rest_api_init, so the fixtures must exist before parent::set_up()
		// fires that action. Registered once: a second call would be a
		// _doing_it_wrong(), and the callbacks read static state anyway.
		if ( ! isset( quickpostr_get_extensions()['note'] ) ) {
			quickpostr_register_extension(
				'note',
				array(
					'script'        => 'quickpostr-composer-view',
					'schema'        => array( 'type' => 'string' ),
					'save_callback' => array( self::class, 'save_note' ),
				)
			);
			quickpostr_register_extension(
				'flaky',
				array(
					'script'        => 'quickpostr-composer-view',
					'schema'        => array( 'type' => 'integer' ),
					'save_callback' => array( self::class, 'save_flaky' ),
				)
			);
			quickpostr_register_extension(
				'solo',
				array(
					'script'        => 'quickpostr-composer-view',
					'schema'        => array( 'type' => 'integer' ),
					'save_callback' => array( self::class, 'save_solo' ),
					'standalone'    => true,
				)
			);
		}

		// WP_UnitTestCase keeps one REST server for the whole run, and
		// register_route() appends rather than replaces, so a server built
		// before the fixtures existed would keep answering with the old
		// quickpostr_ext schema. A fresh server picks up the current one.
		$GLOBALS['wp_rest_server'] = null;

		parent::set_up();

		self::$calls = array();
		self::$flaky = 'ok';
		$this->fired = array();

		add_action( 'quickpostr_post_saved', array( $this, 'record_saved' ), 10, 4 );

		$this->author_id = self::factory()->user->create( array( 'role' => 'author' ) );
		wp_set_current_user( $this->author_id );
	}

	public function tear_down(): void {
		remove_action( 'quickpostr_post_saved', array( $this, 'record_saved' ), 10 );
		parent::tear_down();
	}

	/**
	 * Fixture: records the call and writes the note to meta.
	 *
	 * @param mixed   $value The validated value.
	 * @param WP_Post $post  The post.
	 */
	public static function save_note( $value, WP_Post $post ): void {
		self::$calls[] = array( 'note', $value, $post->ID );
		update_post_meta( $post->ID, '_qp_test_note', sanitize_text_field( $value ) );
	}

	/**
	 * Fixture: the standalone extension. Records the call.
	 *
	 * @param mixed   $value The validated value.
	 * @param WP_Post $post  The post.
	 */
	public static function save_solo( $value, WP_Post $post ): void {
		self::$calls[] = array( 'solo', $value, $post->ID );
	}

	/**
	 * Fixture: records the call, then misbehaves as instructed.
	 *
	 * @param mixed   $value The validated value.
	 * @param WP_Post $post  The post.
	 * @return WP_Error|null
	 * @throws \RuntimeException When told to.
	 */
	public static function save_flaky( $value, WP_Post $post ) {
		self::$calls[] = array( 'flaky', $value, $post->ID );
		if ( 'throw' === self::$flaky ) {
			throw new \RuntimeException( 'flaky companion' );
		}
		if ( 'error' === self::$flaky ) {
			return new WP_Error( 'flaky', 'flaky companion' );
		}
		return null;
	}

	/**
	 * Listener for quickpostr_post_saved.
	 *
	 * @param WP_Post $post     The post.
	 * @param array   $saved    Saved extension values.
	 * @param mixed   $request  The REST request (unused).
	 * @param bool    $creating Whether the post was just created.
	 */
	public function record_saved( WP_Post $post, array $saved, $request, bool $creating ): void {
		$this->fired[] = array( $post->ID, $saved, $creating );
	}

	/**
	 * Create a post through the core REST route, the way the composer does.
	 *
	 * @param array $body Request body.
	 * @return \WP_REST_Response
	 */
	private function create( array $body ) {
		$request = new WP_REST_Request( 'POST', '/wp/v2/posts' );
		$request->set_header( 'Content-Type', 'application/json' );
		$request->set_body( wp_json_encode( $body ) );
		return rest_get_server()->dispatch( $request );
	}

	/**
	 * A composer post body with the given extension values.
	 *
	 * @param array $ext The quickpostr_ext value.
	 * @return array
	 */
	private function composer_body( array $ext ): array {
		return array(
			'title'          => 'Ext post',
			'content'        => 'body',
			'status'         => 'publish',
			'meta'           => array( '_quickpostr_post' => '1' ),
			'quickpostr_ext' => $ext,
		);
	}

	public function test_a_valid_value_reaches_the_callback_with_the_post(): void {
		$response = $this->create( $this->composer_body( array( 'note' => 'hello' ) ) );

		$this->assertSame( 201, $response->get_status(), wp_json_encode( $response->get_data() ) );
		$post_id = $response->get_data()['id'];

		$this->assertSame( array( array( 'note', 'hello', $post_id ) ), self::$calls );
		$this->assertSame( 'hello', get_post_meta( $post_id, '_qp_test_note', true ) );
	}

	public function test_an_invalid_value_is_rejected_before_any_post_exists(): void {
		$before = wp_count_posts()->publish;

		$response = $this->create( $this->composer_body( array( 'note' => array( 'not', 'a', 'string' ) ) ) );

		$this->assertSame( 400, $response->get_status() );
		$this->assertSame( 'rest_invalid_param', $response->get_data()['code'] );
		$this->assertSame( array(), self::$calls );
		$this->assertSame( $before, wp_count_posts()->publish );
	}

	public function test_an_unregistered_key_is_rejected(): void {
		$response = $this->create( $this->composer_body( array( 'nope' => 1 ) ) );

		$this->assertSame( 400, $response->get_status() );
		$this->assertSame( 'rest_invalid_param', $response->get_data()['code'] );
		$this->assertSame( array(), self::$calls );
	}

	public function test_a_throwing_callback_does_not_stop_the_others_or_the_post(): void {
		self::$flaky = 'throw';

		$response = $this->create(
			$this->composer_body(
				array(
					'flaky' => 7,
					'note'  => 'still here',
				)
			)
		);

		$this->assertSame( 201, $response->get_status(), wp_json_encode( $response->get_data() ) );
		$post_id = $response->get_data()['id'];
		$this->assertSame( 'still here', get_post_meta( $post_id, '_qp_test_note', true ) );
		$this->assertCount( 2, self::$calls );

		$this->assertCount( 1, $this->fired );
		$this->assertSame( array( 'note' => 'still here' ), $this->fired[0][1], 'A throwing callback must not count as saved.' );
	}

	public function test_a_wp_error_return_counts_as_not_saved(): void {
		self::$flaky = 'error';

		$response = $this->create(
			$this->composer_body(
				array(
					'flaky' => 7,
					'note'  => 'ok',
				)
			)
		);

		$this->assertSame( 201, $response->get_status(), wp_json_encode( $response->get_data() ) );
		$this->assertSame( array( 'note' => 'ok' ), $this->fired[0][1] );
	}

	public function test_post_saved_fires_on_create_and_again_on_update(): void {
		$response = $this->create( $this->composer_body( array( 'note' => 'first' ) ) );
		$post_id  = $response->get_data()['id'];

		$this->assertSame( array( array( $post_id, array( 'note' => 'first' ), true ) ), $this->fired );

		$request = new WP_REST_Request( 'PUT', '/wp/v2/posts/' . $post_id );
		$request->set_header( 'Content-Type', 'application/json' );
		$request->set_body( wp_json_encode( array( 'quickpostr_ext' => array( 'note' => 'second' ) ) ) );
		$update = rest_get_server()->dispatch( $request );

		$this->assertSame( 200, $update->get_status() );
		$this->assertCount( 2, $this->fired );
		$this->assertSame( array( $post_id, array( 'note' => 'second' ), false ), $this->fired[1] );
	}

	public function test_post_saved_reports_an_empty_array_when_no_values_were_sent(): void {
		$response = $this->create(
			array(
				'title'   => 'Plain composer post',
				'content' => 'body',
				'status'  => 'publish',
				'meta'    => array( '_quickpostr_post' => '1' ),
			)
		);

		$this->assertSame( 201, $response->get_status(), wp_json_encode( $response->get_data() ) );
		$this->assertCount( 1, $this->fired );
		$this->assertSame( array(), $this->fired[0][1] );
	}

	public function test_a_post_without_the_composer_flag_still_runs_callbacks_but_fires_no_action(): void {
		$response = $this->create(
			array(
				'title'          => 'Editor post',
				'content'        => 'body',
				'status'         => 'publish',
				'quickpostr_ext' => array( 'note' => 'from elsewhere' ),
			)
		);

		$this->assertSame( 201, $response->get_status(), wp_json_encode( $response->get_data() ) );
		$this->assertCount( 1, self::$calls, 'The field is a public write surface for any client that can edit the post.' );
		$this->assertSame( array(), $this->fired, 'The action is for composer posts only.' );
	}

	public function test_callbacks_need_edit_post_on_the_target(): void {
		$post_id = self::factory()->post->create(
			array(
				'post_status' => 'publish',
				'post_author' => $this->author_id,
			)
		);
		wp_set_current_user( self::factory()->user->create( array( 'role' => 'subscriber' ) ) );

		( new QuickPostr_Extensions() )->update_ext_field( array( 'note' => 'sneaky' ), get_post( $post_id ) );

		$this->assertSame( array(), self::$calls );
		$this->assertSame( '', get_post_meta( $post_id, '_qp_test_note', true ) );
	}

	public function test_the_geo_extension_writes_geotagr_meta(): void {
		$response = $this->create(
			$this->composer_body(
				array(
					'geo' => array(
						'lat'   => 41.4993,
						'lng'   => -81.6944,
						'place' => 'Cleveland',
					),
				)
			)
		);

		$this->assertSame( 201, $response->get_status(), wp_json_encode( $response->get_data() ) );
		$post_id = $response->get_data()['id'];
		$this->assertSame( '41.4993', get_post_meta( $post_id, '_geo_tagr_lat', true ) );
		$this->assertSame( 'Cleveland', get_post_meta( $post_id, '_geo_tagr_place', true ) );
		$this->assertArrayHasKey( 'geo', $this->fired[0][1] );
	}

	/**
	 * A composer post body with no title and no content.
	 *
	 * @param array $ext The quickpostr_ext value; omitted when empty.
	 * @return array
	 */
	private function empty_body( array $ext = array() ): array {
		$body = array(
			'title'   => '',
			'content' => '',
			'status'  => 'publish',
			'meta'    => array( '_quickpostr_post' => '1' ),
		);
		if ( $ext ) {
			$body['quickpostr_ext'] = $ext;
		}
		return $body;
	}

	private function permit_is_pending(): bool {
		return false !== has_filter( 'wp_insert_post_empty_content', array( QuickPostr_Extensions::class, 'allow_empty_post' ) );
	}

	public function test_an_empty_post_is_created_when_a_standalone_extension_has_a_value(): void {
		$response = $this->create( $this->empty_body( array( 'solo' => 603 ) ) );

		$this->assertSame( 201, $response->get_status() );
		$post_id = $response->get_data()['id'];
		$this->assertSame( '', get_post( $post_id )->post_content );
		$this->assertSame( array( array( 'solo', 603, $post_id ) ), self::$calls );
		$this->assertFalse( $this->permit_is_pending() );
	}

	public function test_an_empty_post_is_still_rejected_without_a_standalone_value(): void {
		$before = wp_count_posts()->publish;

		$this->assertSame( 'empty_content', $this->create( $this->empty_body() )->as_error()->get_error_code() );
		$this->assertSame( 'empty_content', $this->create( $this->empty_body( array( 'note' => 'hi' ) ) )->as_error()->get_error_code() );
		$this->assertSame( $before, wp_count_posts()->publish );
		$this->assertSame( array(), self::$calls );
	}

	public function test_a_draft_emptied_of_its_text_can_be_published_with_a_standalone_value(): void {
		$draft_id = $this->create(
			array(
				'title'   => '',
				'content' => 'autosaved text',
				'status'  => 'draft',
				'meta'    => array( '_quickpostr_post' => '1' ),
			)
		)->get_data()['id'];

		$request = new WP_REST_Request( 'POST', '/wp/v2/posts/' . $draft_id );
		$request->set_header( 'Content-Type', 'application/json' );
		$request->set_body( wp_json_encode( $this->empty_body( array( 'solo' => 603 ) ) ) );
		$response = rest_get_server()->dispatch( $request );

		$this->assertSame( 200, $response->get_status() );
		$this->assertSame( 'publish', get_post_status( $draft_id ) );
		$this->assertSame( '', get_post( $draft_id )->post_content );
		$this->assertFalse( $this->permit_is_pending() );
	}

	public function test_an_unused_permit_does_not_carry_over_to_the_next_write(): void {
		// A post with text never asks the filter, so the permit goes unused
		// by the insert and has to be withdrawn afterwards.
		$body            = $this->composer_body( array( 'solo' => 603 ) );
		$body['content'] = 'has text';
		$this->assertSame( 201, $this->create( $body )->get_status() );
		$this->assertFalse( $this->permit_is_pending() );

		// And one left behind by a write that never completed is withdrawn
		// before the next request is judged.
		add_filter( 'wp_insert_post_empty_content', array( QuickPostr_Extensions::class, 'allow_empty_post' ), 10, 2 );
		$this->assertSame( 'empty_content', $this->create( $this->empty_body() )->as_error()->get_error_code() );
	}

	public function test_the_permit_ignores_other_post_types(): void {
		add_filter( 'wp_insert_post_empty_content', array( QuickPostr_Extensions::class, 'allow_empty_post' ), 10, 2 );

		// Core's own answer comes back untouched for another type, and the
		// permit is still there for the post it was issued for.
		$this->assertTrue( apply_filters( 'wp_insert_post_empty_content', true, array( 'post_type' => 'attachment' ) ) );
		$this->assertTrue( $this->permit_is_pending() );

		$this->assertFalse( apply_filters( 'wp_insert_post_empty_content', true, array( 'post_type' => 'post' ) ) );
		$this->assertFalse( $this->permit_is_pending() );
		QuickPostr_Extensions::revoke_empty_permit();
	}

	public function test_the_field_is_write_only(): void {
		$post_id = self::factory()->post->create( array( 'post_status' => 'publish' ) );

		$response = rest_get_server()->dispatch( new WP_REST_Request( 'GET', '/wp/v2/posts/' . $post_id ) );

		$this->assertArrayNotHasKey( 'quickpostr_ext', $response->get_data() );
	}

	public function test_the_field_is_absent_with_an_empty_registry(): void {
		$registered = quickpostr_get_extensions();
		QuickPostr_Extensions::reset();
		unset( $GLOBALS['wp_rest_additional_fields']['post']['quickpostr_ext'] );
		$GLOBALS['wp_rest_server'] = null;

		try {
			$args = rest_get_server()->get_routes( 'wp/v2' )['/wp/v2/posts'][1]['args'];
			$this->assertArrayNotHasKey( 'quickpostr_ext', $args );
			$this->assertArrayHasKey( 'quickpostr_geo', $args, 'The legacy field does not depend on the registry.' );
		} finally {
			// Put the fixtures and geo back for the tests that follow.
			foreach ( $registered as $name => $extension ) {
				QuickPostr_Extensions::register( $name, $extension );
			}
		}
	}
}
