<?php
/**
 * Unit tests for QuickPostr_Extensions registration and schema composition.
 *
 * The REST round trip is covered by the integration suite; this is the
 * validation at the registration boundary, where a companion's mistake has
 * to become a _doing_it_wrong() notice rather than a fatal later.
 *
 * @package QuickPostr
 */

namespace QuickPostr\Tests\Unit;

use Brain\Monkey;
use Brain\Monkey\Functions;
use PHPUnit\Framework\TestCase;
use QuickPostr_Extensions;

/**
 * Registration validation and schema composition.
 *
 * @covers QuickPostr_Extensions
 */
final class ExtensionsRegistryTest extends TestCase {

	protected function setUp(): void {
		parent::setUp();
		Monkey\setUp();
		QuickPostr_Extensions::reset();

		Functions\when( '__' )->returnArg( 1 );
		Functions\when( 'esc_html' )->returnArg( 1 );
	}

	protected function tearDown(): void {
		QuickPostr_Extensions::reset();
		Monkey\tearDown();
		parent::tearDown();
	}

	/**
	 * A definition that passes validation.
	 *
	 * @param array $overrides Keys to change.
	 * @return array
	 */
	private function valid( array $overrides = array() ): array {
		return array_merge(
			array(
				'script'        => 'mood-quickpostr',
				'schema'        => array( 'type' => 'string' ),
				'save_callback' => static function () {},
			),
			$overrides
		);
	}

	public function test_a_valid_definition_registers(): void {
		Functions\expect( '_doing_it_wrong' )->never();

		$this->assertTrue( quickpostr_register_extension( 'mood', $this->valid() ) );
		$this->assertArrayHasKey( 'mood', quickpostr_get_extensions() );
		$this->assertSame( '', quickpostr_get_extensions()['mood']['style'] );
		$this->assertNull( quickpostr_get_extensions()['mood']['config'] );
		$this->assertFalse( quickpostr_get_extensions()['mood']['standalone'] );
	}

	public function test_standalone_is_kept_when_declared(): void {
		Functions\expect( '_doing_it_wrong' )->never();

		$this->assertTrue( quickpostr_register_extension( 'watched', $this->valid( array( 'standalone' => true ) ) ) );
		$this->assertTrue( quickpostr_get_extensions()['watched']['standalone'] );
	}

	/**
	 * Each invalid definition produces one notice and no registration.
	 *
	 * @dataProvider rejected_definitions
	 *
	 * @param string $name The extension name.
	 * @param array  $args The definition.
	 */
	public function test_a_bad_definition_is_rejected_with_a_notice( string $name, array $args ): void {
		Functions\expect( '_doing_it_wrong' )
			->once()
			->with( 'quickpostr_register_extension', \Mockery::type( 'string' ), '0.21.0' );

		$this->assertFalse( QuickPostr_Extensions::register( $name, $args ) );
		$this->assertSame( array(), quickpostr_get_extensions() );
	}

	/**
	 * Every way a definition can fail validation.
	 *
	 * @return array<string, array{0: string, 1: array}>
	 */
	public function rejected_definitions(): array {
		$valid = array(
			'script'        => 'mood-quickpostr',
			'schema'        => array( 'type' => 'string' ),
			'save_callback' => 'strtoupper',
		);

		return array(
			'uppercase name'             => array( 'Mood', $valid ),
			'name with colon'            => array( 'ext:mood', $valid ),
			'reserved name title'        => array( 'title', $valid ),
			'reserved name date'         => array( 'date', $valid ),
			'missing script'             => array( 'mood', array_diff_key( $valid, array( 'script' => 1 ) ) ),
			'empty script'               => array( 'mood', array_merge( $valid, array( 'script' => '' ) ) ),
			'missing schema'             => array( 'mood', array_diff_key( $valid, array( 'schema' => 1 ) ) ),
			'schema without type'        => array( 'mood', array_merge( $valid, array( 'schema' => array( 'items' => array() ) ) ) ),
			'missing save_callback'      => array( 'mood', array_diff_key( $valid, array( 'save_callback' => 1 ) ) ),
			'non-callable save_callback' => array( 'mood', array_merge( $valid, array( 'save_callback' => 'no_such_function_xyz' ) ) ),
			'non-callable config'        => array( 'mood', array_merge( $valid, array( 'config' => 'no_such_function_xyz' ) ) ),
			'non-bool standalone'        => array( 'mood', array_merge( $valid, array( 'standalone' => 'yes' ) ) ),
		);
	}

	public function test_a_duplicate_name_is_rejected_and_the_first_kept(): void {
		Functions\expect( '_doing_it_wrong' )->once();

		$first = $this->valid( array( 'script' => 'first' ) );
		$this->assertTrue( QuickPostr_Extensions::register( 'mood', $first ) );
		$this->assertFalse( QuickPostr_Extensions::register( 'mood', $this->valid( array( 'script' => 'second' ) ) ) );
		$this->assertSame( 'first', quickpostr_get_extensions()['mood']['script'] );
	}

	public function test_compose_schema_has_one_property_per_extension_and_rejects_others(): void {
		QuickPostr_Extensions::register( 'mood', $this->valid( array( 'schema' => array( 'type' => 'array' ) ) ) );
		QuickPostr_Extensions::register( 'note', $this->valid() );

		$schema = QuickPostr_Extensions::compose_schema();

		$this->assertSame( 'object', $schema['type'] );
		$this->assertSame( array(), $schema['context'], 'The field must stay out of every response.' );
		$this->assertFalse( $schema['additionalProperties'] );
		$this->assertSame( array( 'mood', 'note' ), array_keys( $schema['properties'] ) );
		$this->assertSame( array( 'type' => 'array' ), $schema['properties']['mood'] );
	}

	public function test_config_for_js_lists_every_extension_and_survives_a_broken_callback(): void {
		QuickPostr_Extensions::register( 'plain', $this->valid() );
		QuickPostr_Extensions::register(
			'rich',
			$this->valid(
				array(
					'config' => static fn() => array( 'popular' => array( 1, 2 ) ),
				)
			)
		);
		QuickPostr_Extensions::register(
			'broken',
			$this->valid(
				array(
					'config' => static function () {
						throw new \RuntimeException( 'nope' );
					},
				)
			)
		);
		QuickPostr_Extensions::register(
			'wrong-type',
			$this->valid( array( 'config' => static fn() => 'not an array' ) )
		);

		$this->assertSame(
			array(
				'plain'      => array(),
				'rich'       => array( 'popular' => array( 1, 2 ) ),
				'broken'     => array(),
				'wrong-type' => array(),
			),
			( new QuickPostr_Extensions() )->config_for_js()
		);
	}

	public function test_the_geo_fallback_registers_for_an_older_geotagr(): void {
		Functions\when( 'geo_tagr_get_post_meta' )->justReturn( null );
		Functions\when( 'geo_tagr_registers_quickpostr_extension' )->justReturn( false );
		Functions\expect( '_doing_it_wrong' )->never();

		( new QuickPostr_Extensions() )->register_geo();

		$this->assertFalse( QuickPostr_Extensions::geotagr_registers_itself() );
		$this->assertArrayHasKey( 'geo', QuickPostr_Extensions::all() );
		$this->assertSame( 'quickpostr-composer-view', QuickPostr_Extensions::all()['geo']['script'] );
	}

	public function test_the_geo_fallback_stands_down_when_geotagr_registers_itself(): void {
		Functions\when( 'geo_tagr_get_post_meta' )->justReturn( null );
		Functions\when( 'geo_tagr_registers_quickpostr_extension' )->justReturn( true );
		Functions\expect( '_doing_it_wrong' )->never();

		( new QuickPostr_Extensions() )->register_geo();

		$this->assertTrue( QuickPostr_Extensions::geotagr_registers_itself() );
		$this->assertSame( array(), QuickPostr_Extensions::all(), 'GeoTagr owns the geo name now.' );
	}

	public function test_reset_forgets_everything(): void {
		QuickPostr_Extensions::register( 'mood', $this->valid() );
		QuickPostr_Extensions::reset();
		$this->assertSame( array(), quickpostr_get_extensions() );
	}
}
