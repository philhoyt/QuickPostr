<?php
/**
 * Uninstall cleanup for QuickPostr.
 *
 * Runs when the plugin is deleted from the Plugins screen — not on deactivation.
 *
 * Removes everything the plugin created: the like records (which carry visitor
 * names, email addresses and a hashed IP), photos shared into the composer but
 * never published, the plugin's own post meta, its taxonomy terms, options,
 * transients, locks and cron event, on every site of a network. Posts the
 * user wrote through the composer are their own content and are deliberately left alone; deleting them here would
 * destroy work the plugin merely helped create. Meta owned by companion
 * plugins (_geo_tagr_*, _videomuxr_*) is theirs to remove.
 *
 * @package QuickPostr
 */

// Only ever reachable through WordPress's uninstall routine.
if ( ! defined( 'WP_UNINSTALL_PLUGIN' ) ) {
	exit;
}

// Class files only declare classes; they are loaded for their constants, so
// a renamed key cannot silently orphan its data here.
require_once __DIR__ . '/includes/class-quickpostr.php';
require_once __DIR__ . '/includes/class-settings.php';
require_once __DIR__ . '/includes/class-lock.php';
require_once __DIR__ . '/includes/class-rest.php';
require_once __DIR__ . '/includes/class-manifest.php';

/**
 * Delete every like-comment, including its meta.
 *
 * Batched so a site with a large number of likes does not exhaust memory.
 */
function quickpostr_uninstall_delete_likes(): void {
	$batch_size = 200;

	do {
		$comments = get_comments(
			array(
				'type'   => QuickPostr_Rest::LIKE_COMMENT_TYPE,
				'status' => 'any',
				'number' => $batch_size,
				'fields' => 'ids',
			)
		);

		$found = count( $comments );

		foreach ( $comments as $comment_id ) {
			// wp_delete_comment( force ) also removes the comment's meta.
			wp_delete_comment( (int) $comment_id, true );
		}
	} while ( $found === $batch_size );
}

/**
 * Remove the private taxonomy's terms.
 *
 * The taxonomy is not registered during uninstall, so it is registered just
 * long enough for term deletion to resolve.
 */
function quickpostr_uninstall_delete_terms(): void {
	register_taxonomy( QuickPostr::SOURCE_TAXONOMY, 'post', array( 'public' => false ) );

	$terms = get_terms(
		array(
			'taxonomy'   => QuickPostr::SOURCE_TAXONOMY,
			'hide_empty' => false,
			'fields'     => 'ids',
		)
	);

	if ( is_wp_error( $terms ) ) {
		return;
	}

	foreach ( $terms as $term_id ) {
		wp_delete_term( (int) $term_id, QuickPostr::SOURCE_TAXONOMY );
	}
}

/**
 * Remove options by name prefix.
 *
 * @param string $prefix The option name prefix.
 */
function quickpostr_uninstall_delete_options( string $prefix ): void {
	global $wpdb;

	$wpdb->query( // phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- no API deletes options by prefix; one-off at uninstall.
		$wpdb->prepare(
			"DELETE FROM {$wpdb->options} WHERE option_name LIKE %s",
			$wpdb->esc_like( $prefix ) . '%'
		)
	);
}

/**
 * Remove transients by prefix, including their timeout rows.
 *
 * Transients expire on their own, but an unexpired one would otherwise sit in
 * wp_options after the plugin is gone.
 *
 * @param string $prefix The transient name prefix (without `_transient_`).
 */
function quickpostr_uninstall_delete_transients( string $prefix ): void {
	quickpostr_uninstall_delete_options( '_transient_' . $prefix );
	quickpostr_uninstall_delete_options( '_transient_timeout_' . $prefix );
}

/**
 * Remove everything the plugin stored on the current site.
 */
function quickpostr_uninstall_site(): void {
	quickpostr_uninstall_delete_likes();
	quickpostr_uninstall_delete_terms();

	// Shared uploads that were never published, however recent and with no
	// time budget, then the flag itself. The sweep must finish first: once
	// the flag is gone an unpublished upload can never be found again.
	( new QuickPostr_Manifest() )->cleanup_pending_shares( 0, 0 );
	delete_post_meta_by_key( QuickPostr_Manifest::PENDING_META );

	// The plugin's own post meta. Deleting a meta key leaves the post intact.
	delete_post_meta_by_key( QuickPostr::POST_FLAG_META );
	delete_post_meta_by_key( QuickPostr::CUSTOM_TITLE_META );
	delete_post_meta_by_key( QuickPostr_Rest::LIKE_COUNT_META );

	// Options, transients, abandoned locks and the scheduled sweep.
	delete_option( QuickPostr_Settings::OPTION_KEY );
	delete_option( QuickPostr::VERSION_OPTION );
	quickpostr_uninstall_delete_transients( 'quickpostr_share_rate_' );
	quickpostr_uninstall_delete_transients( 'quickpostr_like_rate_' );
	quickpostr_uninstall_delete_options( QuickPostr_Lock::OPTION_PREFIX );
	wp_clear_scheduled_hook( QuickPostr_Manifest::CLEANUP_HOOK );

	// Rewrite rules referenced the PWA routes that no longer exist. Deleting
	// the option makes WordPress rebuild them on the next request, which also
	// works for a site switched to with switch_to_blog(), where
	// flush_rewrite_rules() would rebuild from the wrong site's rules.
	delete_option( 'rewrite_rules' );
}

/**
 * Run the per-site cleanup on every site of a network, or on this site.
 *
 * The plugin may have been active on any site, and each keeps its own likes,
 * pending shares, options and cron event.
 */
function quickpostr_uninstall(): void {
	if ( ! is_multisite() ) {
		quickpostr_uninstall_site();
		return;
	}

	$page   = 100;
	$offset = 0;

	do {
		$site_ids = get_sites(
			array(
				'fields' => 'ids',
				'number' => $page,
				'offset' => $offset,
			)
		);

		foreach ( $site_ids as $site_id ) {
			switch_to_blog( (int) $site_id );
			quickpostr_uninstall_site();
			restore_current_blog();
		}

		$found   = count( $site_ids );
		$offset += $page;
	} while ( $found === $page );
}

quickpostr_uninstall();
