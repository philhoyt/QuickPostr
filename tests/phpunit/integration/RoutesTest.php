<?php
/**
 * Integration coverage for the authenticated quickpostr/v1 routes.
 *
 * @package QuickPostr
 */

namespace QuickPostr\Tests\Integration;

use QuickPostr;
use WP_REST_Request;

/**
 * The /settings, /draft and /posts routes.
 */
final class RoutesTest extends QuickPostrTestCase {

	/**
	 * Dispatch a request to the REST server.
	 *
	 * @param string $method HTTP method.
	 * @param string $route  Route under /quickpostr/v1.
	 * @param array  $params Request parameters.
	 * @return \WP_REST_Response
	 */
	private function request( string $method, string $route, array $params = array() ) {
		$request = new WP_REST_Request( $method, '/quickpostr/v1' . $route );
		if ( $params ) {
			// The composer sends a JSON body, which forward_to_core() reads.
			$request->set_header( 'Content-Type', 'application/json' );
			$request->set_body( wp_json_encode( $params ) );
		}
		return rest_get_server()->dispatch( $request );
	}

	/**
	 * A QuickPostr draft by the given author.
	 *
	 * @param int $author User ID.
	 * @return int Post ID.
	 */
	private function quickpostr_draft( int $author ): int {
		$post_id = self::factory()->post->create(
			array(
				'post_status' => 'draft',
				'post_author' => $author,
			)
		);
		update_post_meta( $post_id, QuickPostr::POST_FLAG_META, '1' );
		return $post_id;
	}

	/**
	 * Every route refuses a logged-out visitor.
	 *
	 * @return array<string, array{string, string}>
	 */
	public static function routes(): array {
		return array(
			'settings'    => array( 'GET', '/settings' ),
			'draft'       => array( 'GET', '/draft' ),
			'create post' => array( 'POST', '/posts' ),
			'update post' => array( 'POST', '/posts/1' ),
		);
	}

	/**
	 * A logged-out request is refused before the handler runs.
	 *
	 * @dataProvider routes
	 *
	 * @param string $method HTTP method.
	 * @param string $route  Route under /quickpostr/v1.
	 */
	public function test_logged_out_requests_get_401( string $method, string $route ): void {
		wp_set_current_user( 0 );

		$response = $this->request( $method, $route );

		$this->assertSame( 401, $response->get_status() );
	}

	public function test_settings_omit_server_only_keys(): void {
		wp_set_current_user( self::factory()->user->create( array( 'role' => 'author' ) ) );

		$response = $this->request( 'GET', '/settings' );
		$data     = $response->get_data();

		$this->assertSame( 200, $response->get_status() );
		$this->assertArrayHasKey( 'default_status', $data );
		foreach ( array( 'allowed_roles', 'hide_admin_bar', 'front_end_edit' ) as $key ) {
			$this->assertArrayNotHasKey( $key, $data );
		}
	}

	public function test_draft_returns_only_the_current_authors_draft(): void {
		$author = self::factory()->user->create( array( 'role' => 'author' ) );
		$other  = self::factory()->user->create( array( 'role' => 'author' ) );
		$mine   = $this->quickpostr_draft( $author );
		$this->quickpostr_draft( $other );
		wp_set_current_user( $author );

		$response = $this->request( 'GET', '/draft' );

		$this->assertSame( 200, $response->get_status() );
		$this->assertSame( $mine, $response->get_data()['id'] );
	}

	public function test_draft_is_null_without_one(): void {
		$other = self::factory()->user->create( array( 'role' => 'author' ) );
		$this->quickpostr_draft( $other );
		wp_set_current_user( self::factory()->user->create( array( 'role' => 'author' ) ) );

		$response = $this->request( 'GET', '/draft' );

		$this->assertSame( 200, $response->get_status() );
		$this->assertNull( $response->get_data() );
	}

	public function test_post_proxy_refuses_a_contributor_publishing(): void {
		wp_set_current_user( self::factory()->user->create( array( 'role' => 'contributor' ) ) );
		$before = (int) wp_count_posts()->publish;

		$response = $this->request(
			'POST',
			'/posts',
			array(
				'content' => 'Hello',
				'status'  => 'publish',
			)
		);

		$this->assertSame( 403, $response->get_status() );
		wp_cache_delete( _count_posts_cache_key(), 'counts' );
		$this->assertSame( $before, (int) wp_count_posts()->publish );
	}

	public function test_post_proxy_refuses_editing_another_authors_post(): void {
		$owner   = self::factory()->user->create( array( 'role' => 'author' ) );
		$post_id = self::factory()->post->create(
			array(
				'post_author'  => $owner,
				'post_content' => 'Original',
			)
		);
		wp_set_current_user( self::factory()->user->create( array( 'role' => 'author' ) ) );

		$response = $this->request( 'POST', '/posts/' . $post_id, array( 'content' => 'Changed' ) );

		$this->assertSame( 403, $response->get_status() );
		$this->assertSame( 'Original', get_post( $post_id )->post_content );
	}

	public function test_post_proxy_creates_a_post_for_an_author(): void {
		$author = self::factory()->user->create( array( 'role' => 'author' ) );
		wp_set_current_user( $author );

		$response = $this->request(
			'POST',
			'/posts',
			array(
				'content' => 'Hello from the proxy',
				'status'  => 'publish',
			)
		);

		$this->assertSame( 201, $response->get_status() );
		$post = get_post( $response->get_data()['id'] );
		$this->assertSame( $author, (int) $post->post_author );
		$this->assertSame( 'publish', $post->post_status );
	}
}
