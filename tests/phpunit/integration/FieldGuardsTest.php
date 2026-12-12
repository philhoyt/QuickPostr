<?php
/**
 * Capability guards on QuickPostr's writable post fields and meta (TST-06,
 * SEC-04 in the 2026-12-11 audit).
 *
 * @package QuickPostr
 */

namespace QuickPostr\Tests\Integration;

use QuickPostr;
use QuickPostr_Rest;

/**
 * The fields check edit_post on the target post, not a role.
 */
final class FieldGuardsTest extends QuickPostrTestCase {

	private int $post_id;

	public function set_up(): void {
		parent::set_up();

		$this->post_id = self::factory()->post->create(
			array(
				'post_status' => 'publish',
				'post_author' => self::factory()->user->create( array( 'role' => 'author' ) ),
			)
		);
	}

	private function as_role( string $role ): void {
		wp_set_current_user( self::factory()->user->create( array( 'role' => $role ) ) );
	}

	public function test_another_author_cannot_set_the_composer_flag(): void {
		$this->as_role( 'author' );

		$this->assertFalse( current_user_can( 'edit_post_meta', $this->post_id, QuickPostr::POST_FLAG_META ) );
	}

	public function test_an_editor_can_set_the_composer_flag(): void {
		$this->as_role( 'editor' );

		$this->assertTrue( current_user_can( 'edit_post_meta', $this->post_id, QuickPostr::POST_FLAG_META ) );
	}

	public function test_a_subscriber_cannot_write_location_meta(): void {
		$this->as_role( 'subscriber' );

		( new QuickPostr_Rest() )->update_geo_field( array( 'place' => 'Sneaky' ), get_post( $this->post_id ) );

		$this->assertSame( '', get_post_meta( $this->post_id, '_geo_tagr_place', true ) );
	}
}
