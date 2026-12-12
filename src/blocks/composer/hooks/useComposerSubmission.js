/**
 * Submit state and the shared submit flow for the four composers.
 */
import { useState } from '@wordpress/element';
import { __ } from '@wordpress/i18n';
import { createPost, updatePost } from '../api.js';
import { submissionFields } from '../submissionFields.js';
import { config } from '../config.js';

/** How long the "Posted!" flash stays up, in ms. */
const FLASH_MS = 2500;

/**
 * Props Composer.jsx hands every composer.
 *
 * @typedef {Object} ComposerProps
 * @property {(post: Object) => void}                                            onSuccess         Called with the saved post.
 * @property {string}                                                            postDate          datetime-local value, '' for "now".
 * @property {string}                                                            title             Title override, '' to let PHP generate one.
 * @property {(title: string) => void}                                           onTitleChange     Sets the title override.
 * @property {(state: {autoTitle: string, text: string, busy: boolean}) => void} onStateChange     Reports state for the meta bar.
 * @property {() => Object}                                                      collectExtensions Extension request fields.
 */

/**
 * The categories a fresh composer starts with: the site's default category
 * setting, if there is one.
 *
 * @return {number[]} Category IDs.
 */
function defaultCategories() {
	return config.settings?.defaultCategory
		? [ config.settings.defaultCategory ]
		: [];
}

/**
 * Tag/category selection, submit state, and the submit → reset → "Posted!"
 * flash sequence every composer shares.
 *
 * @param {ComposerProps} props The composer's props.
 * @return {{
 *   submit: (buildFields: () => (Object|Promise<Object>), options?: {draftId?: number|null, onReset?: () => void, onSettled?: () => void}) => Promise<void>,
 *   submitting: boolean,
 *   error: string|null,
 *   setError: (error: string|null) => void,
 *   flash: boolean,
 *   submitLabel: string,
 *   termProps: Object,
 * }} Submission state and actions. Spread termProps into <TagInput>.
 */
export default function useComposerSubmission( {
	onSuccess,
	postDate,
	title,
	onTitleChange,
	collectExtensions,
} ) {
	const [ selectedTags, setSelectedTags ] = useState( [] );
	const [ selectedCategories, setSelectedCategories ] =
		useState( defaultCategories );
	const [ submitting, setSubmitting ] = useState( false );
	const [ error, setError ] = useState( null );
	const [ flash, setFlash ] = useState( false );

	const defaultStatus = config.settings?.defaultStatus ?? 'publish';

	/**
	 * Save the post, then reset the composer.
	 *
	 * @param {() => (Object|Promise<Object>)} buildFields       Returns the composer's own
	 *                                                           fields (content, format,
	 *                                                           media); may upload first.
	 * @param {Object}                         options
	 * @param {number|null}                    options.draftId   Publish this draft instead
	 *                                                           of creating a post.
	 * @param {() => void}                     options.onReset   Clears the composer's own
	 *                                                           state after a save.
	 * @param {() => void}                     options.onSettled Runs after success or failure.
	 */
	async function submit(
		buildFields,
		{ draftId = null, onReset, onSettled } = {}
	) {
		setSubmitting( true );
		setError( null );

		try {
			const fields = submissionFields( await buildFields(), {
				title,
				status: defaultStatus,
				tags: selectedTags,
				categories: selectedCategories,
				extensionFields: collectExtensions?.() ?? {},
				postDate,
				updatesExistingPost: !! draftId,
			} );
			const wpPost = draftId
				? await updatePost( draftId, fields )
				: await createPost( fields );

			onSuccess?.( wpPost );

			onReset?.();
			onTitleChange?.( '' );
			setSelectedTags( [] );
			setSelectedCategories( defaultCategories() );
			setFlash( true );
			setTimeout( () => setFlash( false ), FLASH_MS );
		} catch ( err ) {
			setError(
				err.message ??
					__( 'Failed to publish. Please try again.', 'quickpostr' )
			);
		} finally {
			setSubmitting( false );
			onSettled?.();
		}
	}

	return {
		submit,
		submitting,
		error,
		setError,
		flash,
		submitLabel:
			defaultStatus === 'draft'
				? __( 'Save Draft', 'quickpostr' )
				: __( 'Post', 'quickpostr' ),
		termProps: {
			selectedTags,
			selectedCategories,
			onTagsChange: setSelectedTags,
			onCategoriesChange: setSelectedCategories,
		},
	};
}
