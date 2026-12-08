import { useSyncExternalStore } from '@wordpress/element';

const EMPTY = [];
const noSubscribe = () => () => {};
const noExtensions = () => EMPTY;

/**
 * The registered companion extensions, re-rendering when one lands.
 *
 * `quickpostr-extensions` is a dependency of the composer script, so the
 * registry is normally there before this runs. If a plugin dequeues it, the
 * composer behaves as if no extension exists rather than throwing.
 *
 * The registry's `getExtensions()` returns the same array until the next
 * registration, which is what `useSyncExternalStore` needs to avoid a
 * re-render loop.
 *
 * @return {Object[]} Extensions sorted by priority.
 */
export default function useExtensions() {
	const registry = window.quickpostr;
	return useSyncExternalStore(
		registry?.subscribe ?? noSubscribe,
		registry?.getExtensions ?? noExtensions,
		noExtensions
	);
}
