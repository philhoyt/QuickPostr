/**
 * Front-end entry point.
 *
 * Mounts the React Composer into the block's wrapper div.
 * React and `@wordpress/rich-text` are externalized: the build's
 * view.asset.php lists wp-element, react-jsx-runtime and wp-rich-text as
 * dependencies, so the composer shares the React copy WordPress serves. A
 * companion built with `@wordpress/scripts` gets the same copy, which is what
 * lets its chips use hooks inside the composer tree.
 */
import { createRoot } from '@wordpress/element';
import Composer from './Composer.jsx';
import { registerGeoExtension } from './extensions/geo.js';

// Location is a first-party extension; registering it before the first render
// means it is seeded with the rest, not a frame later.
registerGeoExtension();

document.querySelectorAll( '.quickpostr-composer-root' ).forEach( ( el ) => {
	createRoot( el ).render( <Composer /> );
} );

// Register the service worker so QuickPostr is installable as a PWA and can
// receive shared photos. Served from the site root, so its scope is the whole
// site. Registration failures are non-fatal — the composer still works.
const swUrl = window.quickpostrConfig?.pwa?.swUrl;
if ( swUrl && 'serviceWorker' in navigator ) {
	window.addEventListener( 'load', () => {
		navigator.serviceWorker
			.register( swUrl, { scope: '/' } )
			.catch( () => {} );
	} );
}
