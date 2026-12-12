<?php // phpcs:ignore WordPress.Files.FileName.InvalidClassFileName -- short name intentional; class is QuickPostr_Lock.
/**
 * Short-lived mutual-exclusion locks.
 *
 * @package QuickPostr
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Class QuickPostr_Lock
 *
 * A non-blocking lock that is atomic with or without a persistent object
 * cache. With one, wp_cache_add() only succeeds for the first caller. Without
 * one, the lock is a row in the options table written with INSERT IGNORE, the
 * same technique core's WP_Upgrader::create_lock() uses: the unique key on
 * option_name makes the second insert a no-op, so exactly one request wins.
 *
 * The option rows are written and removed with $wpdb directly, never through
 * the options API, so they never enter the alloptions or notoptions caches.
 */
class QuickPostr_Lock {

	/**
	 * Option name prefix for database-backed locks. uninstall.php deletes rows
	 * matching it in case a request died while holding one.
	 */
	const OPTION_PREFIX = '_quickpostr_lock_';

	/**
	 * Object cache group for cache-backed locks.
	 */
	const CACHE_GROUP = 'quickpostr_lock';

	/**
	 * Try to take a lock.
	 *
	 * @param string $name Lock name; hashed, so any length is fine.
	 * @param int    $ttl  Seconds after which an unreleased lock is considered abandoned.
	 * @return bool True when this caller now holds the lock.
	 */
	public static function acquire( string $name, int $ttl ): bool {
		$key = self::key( $name );

		if ( wp_using_ext_object_cache() ) {
			return wp_cache_add( $key, time(), self::CACHE_GROUP, $ttl );
		}

		if ( self::insert_row( $key ) ) {
			return true;
		}

		// A request that died while holding the lock leaves its row behind.
		// Take over a lock older than its TTL, once.
		global $wpdb;
		$locked_at = (int) $wpdb->get_var( $wpdb->prepare( "SELECT option_value FROM {$wpdb->options} WHERE option_name = %s", $key ) ); // phpcs:ignore WordPress.DB.DirectDatabaseQuery -- lock rows bypass the options API and its caches on purpose.

		if ( $locked_at > time() - $ttl ) {
			return false;
		}

		self::release( $name );

		return self::insert_row( $key );
	}

	/**
	 * Release a lock taken with acquire().
	 *
	 * @param string $name Lock name.
	 */
	public static function release( string $name ): void {
		$key = self::key( $name );

		if ( wp_using_ext_object_cache() ) {
			wp_cache_delete( $key, self::CACHE_GROUP );
			return;
		}

		global $wpdb;
		$wpdb->delete( $wpdb->options, array( 'option_name' => $key ), array( '%s' ) ); // phpcs:ignore WordPress.DB.DirectDatabaseQuery -- lock rows bypass the options API and its caches on purpose.
	}

	/**
	 * Storage key for a lock name.
	 *
	 * @param string $name Lock name.
	 * @return string
	 */
	public static function key( string $name ): string {
		return self::OPTION_PREFIX . md5( $name );
	}

	/**
	 * Insert the lock row; a no-op when another request already holds it.
	 *
	 * @param string $key Option name.
	 * @return bool True when the row was inserted by this call.
	 */
	private static function insert_row( string $key ): bool {
		global $wpdb;

		return (bool) $wpdb->query( $wpdb->prepare( "INSERT IGNORE INTO {$wpdb->options} ( option_name, option_value, autoload ) VALUES ( %s, %s, 'off' )", $key, (string) time() ) ); // phpcs:ignore WordPress.DB.DirectDatabaseQuery -- atomic insert is the lock; the options API cannot express it.
	}
}
