<?php // phpcs:ignore WordPress.Files.FileName.InvalidClassFileName -- short name intentional; class is QuickPostr_Rate_Limit.
/**
 * Fixed-window rate limiting on transients.
 *
 * @package QuickPostr
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Class QuickPostr_Rate_Limit
 */
class QuickPostr_Rate_Limit {

	/**
	 * Count one attempt against a key, unless its window is already full.
	 *
	 * The read-then-write is not atomic; callers that need a hard ceiling hold
	 * a QuickPostr_Lock around it.
	 *
	 * @param string $key    Transient name; the caller's prefix plus a subject.
	 * @param int    $limit  Attempts allowed per window. 0 or less disables the limit.
	 * @param int    $window Window length in seconds, starting at the first attempt.
	 * @return bool True when the window is exhausted (the attempt is not counted).
	 */
	public static function exceeded( string $key, int $limit, int $window ): bool {
		if ( $limit <= 0 ) {
			return false;
		}

		$count = (int) get_transient( $key );

		if ( $count >= $limit ) {
			return true;
		}

		set_transient( $key, $count + 1, $window );

		return false;
	}
}
