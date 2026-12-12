<?php
/**
 * Integration coverage for uninstall.php.
 *
 * @package QuickPostr
 */

namespace QuickPostr\Tests\Integration;

use QuickPostr_Lock;
use QuickPostr_Manifest;
use QuickPostr_Rest;

/**
 * Uninstall removes what the plugin stored.
 */
final class UninstallTest extends QuickPostrTestCase {

	/**
	 * Run uninstall.php. It defines its helper functions, so it can only be
	 * required once per process; later calls run the entry point directly.
	 */
	private function uninstall(): void {
		if ( ! defined( 'WP_UNINSTALL_PLUGIN' ) ) {
			define( 'WP_UNINSTALL_PLUGIN', 'quickpostr/quickpostr.php' );
		}

		if ( function_exists( 'quickpostr_uninstall' ) ) {
			quickpostr_uninstall();
			return;
		}

		require dirname( __DIR__, 3 ) . '/uninstall.php';
	}

	public function test_removes_likes_options_meta_locks_and_cron(): void {
		$post_id    = self::factory()->post->create( array( 'post_status' => 'publish' ) );
		$comment_id = wp_insert_comment(
			array(
				'comment_post_ID' => $post_id,
				'comment_type'    => 'quickpostr_like',
				'comment_author'  => 'Ada',
				'comment_meta'    => array( QuickPostr_Rest::LIKE_IP_META => 'hash' ),
			)
		);
		update_post_meta( $post_id, '_quickpostr_post', '1' );
		update_option( 'quickpostr_settings', array( 'strip_exif' => true ) );
		update_option( 'quickpostr_version', '0.22.0' );
		set_transient( 'quickpostr_like_rate_abc', 3, MINUTE_IN_SECONDS );
		QuickPostr_Lock::acquire( 'left-behind', 10 );
		wp_schedule_event( time(), 'daily', QuickPostr_Manifest::CLEANUP_HOOK );

		$this->uninstall();

		$this->assertNull( get_comment( $comment_id ) );
		$this->assertSame( '', get_comment_meta( $comment_id, QuickPostr_Rest::LIKE_IP_META, true ) );
		$this->assertNotNull( get_post( $post_id ), 'Posts written with the composer stay.' );
		$this->assertSame( '', get_post_meta( $post_id, '_quickpostr_post', true ) );
		$this->assertFalse( get_option( 'quickpostr_settings' ) );
		$this->assertFalse( get_option( 'quickpostr_version' ) );
		// Deleted with SQL, so read the table rather than the request's cache.
		global $wpdb;
		$this->assertSame(
			'0',
			$wpdb->get_var( "SELECT COUNT(*) FROM {$wpdb->options} WHERE option_name LIKE '%quickpostr_like_rate_abc'" ) // phpcs:ignore WordPress.DB.DirectDatabaseQuery
		);
		$this->assertTrue( QuickPostr_Lock::acquire( 'left-behind', 10 ), 'The abandoned lock row is gone.' );
		QuickPostr_Lock::release( 'left-behind' );
		$this->assertFalse( wp_next_scheduled( QuickPostr_Manifest::CLEANUP_HOOK ) );
	}

	/**
	 * PRV-01 (2026-12-11 audit): every pending share is deleted before the
	 * flag that finds them is removed, however many batches that takes.
	 */
	public function test_deletes_every_pending_share_across_batches(): void {
		$ids = array();
		for ( $i = 0; $i < 51; $i++ ) {
			$ids[] = self::factory()->post->create(
				array(
					'post_type'   => 'attachment',
					'post_status' => 'inherit',
				)
			);
			update_post_meta( end( $ids ), QuickPostr_Manifest::PENDING_META, time() );
		}

		$this->uninstall();

		foreach ( $ids as $id ) {
			$this->assertNull( get_post( $id ) );
		}
	}

	/**
	 * PRV-02 (2026-12-11 audit): on a network every site is cleaned.
	 */
	public function test_cleans_every_site_on_a_network(): void {
		if ( ! is_multisite() ) {
			$this->markTestSkipped( 'Needs a multisite test install.' );
		}

		$site_id = self::factory()->blog->create();
		switch_to_blog( $site_id );
		update_option( 'quickpostr_settings', array( 'strip_exif' => true ) );
		restore_current_blog();

		$this->uninstall();

		switch_to_blog( $site_id );
		$this->assertFalse( get_option( 'quickpostr_settings' ) );
		restore_current_blog();
	}
}
