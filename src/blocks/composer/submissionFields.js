/**
 * The REST body every composer sends. Kept apart from the hook that uses it
 * so it can be unit-tested without React.
 */
import { QUICKPOSTR_POST_META } from './api.js';
import { toRestDate } from './postDate.js';

/**
 * The REST body for a composer's post: its own fields plus the ones every
 * composer sends.
 *
 * @param {Object}   composerFields             Content, format and any media fields.
 * @param {Object}   shared
 * @param {string}   shared.title               Title override.
 * @param {string}   shared.status              Post status.
 * @param {number[]} shared.tags
 * @param {number[]} shared.categories
 * @param {Object}   shared.extensionFields     From collectExtensions().
 * @param {string}   shared.postDate            datetime-local value, '' for "now".
 * @param {boolean}  shared.updatesExistingPost True when publishing an existing
 *                                              draft, which already carries the
 *                                              QuickPostr meta flag.
 * @return {Object} Post fields for createPost() / updatePost().
 */
export function submissionFields(
	composerFields,
	{
		title,
		status,
		tags,
		categories,
		extensionFields,
		postDate,
		updatesExistingPost,
	}
) {
	const date = toRestDate( postDate );
	return {
		title: title.trim(),
		...composerFields,
		status,
		tags,
		categories,
		...( updatesExistingPost
			? {}
			: { meta: { [ QUICKPOSTR_POST_META ]: '1' } } ),
		...extensionFields,
		...( date ? { date } : {} ),
	};
}
