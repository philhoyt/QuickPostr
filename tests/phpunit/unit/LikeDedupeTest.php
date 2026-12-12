<?php
/**
 * Unit tests for the anonymous-like IP dedupe helper (SEC-01 hardening).
 *
 * @package QuickPostr
 */

namespace QuickPostr\Tests\Unit;

use Brain\Monkey;
use Brain\Monkey\Functions;
use PHPUnit\Framework\TestCase;
use QuickPostr_Rest;

/**
 * Anonymous like dedupe.
 *
 * @covers QuickPostr_Rest::anonymous_like_exists_by_ip
 * @covers QuickPostr_Rest::anonymous_like_already_exists
 */
final class LikeDedupeTest extends TestCase {

	private QuickPostr_Rest $rest;

	protected function setUp(): void {
		parent::setUp();
		Monkey\setUp();
		// The IP is stored as a salted hash, never raw; stub the salt-dependent
		// hash so the dedupe query shape can be asserted deterministically.
		Functions\when( 'wp_hash' )->alias(
			static function ( $data ) {
				return 'hashed:' . md5( (string) $data );
			}
		);
		$this->rest = new QuickPostr_Rest();
	}

	protected function tearDown(): void {
		Monkey\tearDown();
		parent::tearDown();
	}

	public function test_empty_ip_short_circuits_without_querying(): void {
		// get_comments must never run for an empty IP.
		Functions\expect( 'get_comments' )->never();

		$this->assertFalse( $this->rest->anonymous_like_exists_by_ip( 123, '' ) );
	}

	public function test_existing_like_from_ip_returns_true(): void {
		Functions\expect( 'get_comments' )
			->once()
			->andReturn( array( (object) array( 'comment_ID' => 7 ) ) );

		$this->assertTrue( $this->rest->anonymous_like_exists_by_ip( 123, '203.0.113.5' ) );
	}

	public function test_no_like_from_ip_returns_false(): void {
		Functions\expect( 'get_comments' )
			->once()
			->andReturn( array() );

		$this->assertFalse( $this->rest->anonymous_like_exists_by_ip( 123, '203.0.113.5' ) );
	}

	/**
	 * The bypass this suite previously missed.
	 *
	 * Only the individual helpers had coverage, so the composition in
	 * toggle_like() went untested and a fresh email skipped the IP check
	 * entirely — letting one client like a post without limit.
	 */
	public function test_fresh_email_does_not_skip_the_ip_check(): void {
		// No like on file for this address...
		Functions\when( 'get_comments' )->alias(
			static function ( $args ) {
				// ...but the IP has liked before.
				return isset( $args['meta_key'] )
					? array( (object) array( 'comment_ID' => 7 ) )
					: array();
			}
		);

		$this->assertTrue(
			$this->rest->anonymous_like_already_exists( 123, 'brand-new@example.test', '203.0.113.5' ),
			'A previously unseen email must still be blocked by the IP check.'
		);
	}

	public function test_known_email_is_blocked_even_from_a_new_ip(): void {
		Functions\when( 'get_comments' )->alias(
			static function ( $args ) {
				// Email match; the IP is unseen.
				return isset( $args['author_email'] )
					? array( (object) array( 'comment_ID' => 9 ) )
					: array();
			}
		);

		$this->assertTrue(
			$this->rest->anonymous_like_already_exists( 123, 'seen@example.test', '198.51.100.9' )
		);
	}

	public function test_unseen_email_and_unseen_ip_is_allowed(): void {
		Functions\when( 'get_comments' )->justReturn( array() );

		$this->assertFalse(
			$this->rest->anonymous_like_already_exists( 123, 'new@example.test', '198.51.100.9' )
		);
	}

	public function test_name_only_like_is_still_deduped_by_ip(): void {
		Functions\when( 'get_comments' )->alias(
			static function ( $args ) {
				return isset( $args['meta_key'] )
					? array( (object) array( 'comment_ID' => 11 ) )
					: array();
			}
		);

		$this->assertTrue( $this->rest->anonymous_like_already_exists( 123, '', '203.0.113.5' ) );
	}

	/**
	 * SEC-01 (2026-12-11 audit): an IPv6 client rotating inside its /64 must
	 * map to one dedupe and rate-limit subject.
	 */
	public function test_ipv6_addresses_in_one_64_share_a_subject(): void {
		$this->assertSame( '2001:db8:1:2::/64', QuickPostr_Rest::like_ip_subject( '2001:db8:1:2::1' ) );
		$this->assertSame(
			QuickPostr_Rest::like_ip_subject( '2001:db8:1:2::1' ),
			QuickPostr_Rest::like_ip_subject( '2001:db8:1:2:ffff:ffff:ffff:fffe' )
		);
	}

	public function test_ipv6_addresses_in_different_64s_differ(): void {
		$this->assertNotSame(
			QuickPostr_Rest::like_ip_subject( '2001:db8:1:2::1' ),
			QuickPostr_Rest::like_ip_subject( '2001:db8:1:3::1' )
		);
	}

	public function test_ipv4_stays_exact(): void {
		$this->assertSame( '203.0.113.5', QuickPostr_Rest::like_ip_subject( '203.0.113.5' ) );
		$this->assertNotSame(
			QuickPostr_Rest::like_ip_subject( '203.0.113.5' ),
			QuickPostr_Rest::like_ip_subject( '203.0.113.6' )
		);
	}

	public function test_ipv4_mapped_ipv6_is_its_ipv4_address(): void {
		$this->assertSame( '203.0.113.5', QuickPostr_Rest::like_ip_subject( '::ffff:203.0.113.5' ) );
	}

	public function test_non_ip_input_is_returned_unchanged(): void {
		$this->assertSame( 'not-an-ip', QuickPostr_Rest::like_ip_subject( 'not-an-ip' ) );
	}

	public function test_ipv6_dedupe_query_hashes_the_64(): void {
		Functions\expect( 'get_comments' )
			->once()
			->with(
				\Mockery::on(
					static function ( $args ) {
						return 'hashed:' . md5( 'quickpostr_like_ip|2001:db8:1:2::/64' ) === $args['meta_value'];
					}
				)
			)
			->andReturn( array() );

		$this->assertFalse( $this->rest->anonymous_like_exists_by_ip( 123, '2001:db8:1:2:aaaa::9' ) );
	}

	public function test_query_is_scoped_to_anonymous_like_for_post_and_ip(): void {
		Functions\expect( 'get_comments' )
			->once()
			->with(
				\Mockery::on(
					static function ( $args ) {
						return 123 === $args['post_id']
							// The raw IP must never reach the query.
							&& ! isset( $args['author_ip'] )
							&& '_quickpostr_like_ip' === $args['meta_key']
							&& 'hashed:' . md5( 'quickpostr_like_ip|203.0.113.5' ) === $args['meta_value']
							&& 0 === $args['user_id']
							&& 'quickpostr_like' === $args['type']
							&& 'approve' === $args['status']
							&& 1 === $args['number'];
					}
				)
			)
			->andReturn( array() );

		// Return value also asserted so the test is not flagged risky; the
		// argument shape itself is verified by the Mockery expectation above.
		$this->assertFalse(
			$this->rest->anonymous_like_exists_by_ip( 123, '203.0.113.5' )
		);
	}
}
