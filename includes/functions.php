<?php
/**
 * Public functions for companion plugins.
 *
 * Everything else in QuickPostr is a class; these are the two entry points a
 * companion is expected to call, so they are plain functions a companion can
 * guard with function_exists().
 *
 * @package QuickPostr
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Register a composer extension.
 *
 * Call from a callback on the quickpostr_register_extensions action. See
 * QuickPostr_Extensions::register() for the accepted $args and docs/extensions.md
 * for the full contract.
 *
 * @since 0.21.0
 *
 * @param string $name Extension name, [a-z0-9-]+.
 * @param array  $args Extension definition: script, schema, save_callback, and optionally style and config.
 * @return bool False, with a _doing_it_wrong() notice, when the definition is rejected.
 */
function quickpostr_register_extension( string $name, array $args ): bool {
	return QuickPostr_Extensions::register( $name, $args );
}

/**
 * Every registered composer extension, keyed by name.
 *
 * @since 0.21.0
 *
 * @return array<string, array>
 */
function quickpostr_get_extensions(): array {
	return QuickPostr_Extensions::all();
}
