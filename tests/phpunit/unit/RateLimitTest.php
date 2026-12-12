<?php
/**
 * Unit tests for the shared transient rate limiter.
 *
 * @package QuickPostr
 */

namespace QuickPostr\Tests\Unit;

use Brain\Monkey;
use Brain\Monkey\Functions;
use PHPUnit\Framework\TestCase;
use QuickPostr_Rate_Limit;

/**
 * QuickPostr_Rate_Limit::exceeded().
 *
 * @covers QuickPostr_Rate_Limit::exceeded
 */
final class RateLimitTest extends TestCase {

	/**
	 * Fake transient store.
	 *
	 * @var array<string, int>
	 */
	private array $store = array();

	protected function setUp(): void {
		parent::setUp();
		Monkey\setUp();
		Functions\when( 'get_transient' )->alias( fn( $key ) => $this->store[ $key ] ?? false );
		Functions\when( 'set_transient' )->alias(
			function ( $key, $value ) {
				$this->store[ $key ] = $value;
				return true;
			}
		);
	}

	protected function tearDown(): void {
		Monkey\tearDown();
		parent::tearDown();
	}

	public function test_allows_up_to_the_limit_then_refuses(): void {
		$this->assertFalse( QuickPostr_Rate_Limit::exceeded( 'k', 2, 60 ) );
		$this->assertFalse( QuickPostr_Rate_Limit::exceeded( 'k', 2, 60 ) );
		$this->assertTrue( QuickPostr_Rate_Limit::exceeded( 'k', 2, 60 ) );
		$this->assertSame( 2, $this->store['k'], 'A refused attempt is not counted.' );
	}

	public function test_keys_are_independent(): void {
		$this->assertFalse( QuickPostr_Rate_Limit::exceeded( 'a', 1, 60 ) );
		$this->assertFalse( QuickPostr_Rate_Limit::exceeded( 'b', 1, 60 ) );
	}

	public function test_a_zero_limit_disables_the_check(): void {
		Functions\expect( 'set_transient' )->never();
		$this->assertFalse( QuickPostr_Rate_Limit::exceeded( 'k', 0, 60 ) );
	}
}
