/**
 * The composer's post modes, shared by the editor preview (edit.jsx), the
 * front-end mode bar (Composer.jsx) and the title preview (useAutoTitle.js).
 *
 * Mode values must also match the `defaultMode` enum in block.json, which JSON
 * cannot import, and the formats QuickPostr::generate_title() handles in PHP.
 * The mode → composer component map stays in Composer.jsx: this module is part
 * of the editor bundle too, and must not pull the front-end composers into it.
 */
import { __ } from '@wordpress/i18n';

/**
 * The modes in mode-bar order, with their translated labels.
 *
 * A function rather than a constant so each caller translates at the moment it
 * always has: the editor at module load, the front end at render.
 *
 * @return {Array<{value: string, label: string}>} Composer modes.
 */
export function getModes() {
	return [
		{ value: 'status', label: __( 'Status', 'quickpostr' ) },
		{ value: 'photo', label: __( 'Photo', 'quickpostr' ) },
		{ value: 'video', label: __( 'Video', 'quickpostr' ) },
		{ value: 'link', label: __( 'Link', 'quickpostr' ) },
	];
}

/**
 * generateTitle() modes that title the post from its caption rather than its
 * body. 'gallery' is the photo mode with two or more images.
 */
export const CAPTION_TITLE_MODES = [ 'photo', 'gallery', 'video' ];

/**
 * Title labels for a post with no source text, keyed by generateTitle() mode;
 * any other mode is a 'Status'. Same strings as QuickPostr::format_labels(),
 * which labels the stored title.
 */
export const TITLE_FALLBACK_LABELS = {
	photo: __( 'Photo', 'quickpostr' ),
	gallery: __( 'Gallery', 'quickpostr' ),
	video: __( 'Video', 'quickpostr' ),
	link: __( 'Link', 'quickpostr' ),
};
