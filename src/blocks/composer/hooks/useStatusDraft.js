/**
 * The status composer's server-side draft: offer to resume one on mount, and
 * auto-save the text as the user types.
 */
import { useState, useRef, useEffect } from '@wordpress/element';
import {
	createPost,
	updatePost,
	getDraft,
	discardDraft,
	QUICKPOSTR_POST_META,
} from '../api.js';
import {
	buildStatusContent,
	statusContentToEditorHtml,
} from '../statusContent.js';

/** Debounce delay (ms) for draft auto-save. */
const DRAFT_SAVE_DELAY = 800;

/**
 * @param {{current: HTMLElement|null}} editorRef The contenteditable element.
 * @param {(html: string) => void}      setHtml   Sets the composer's HTML state.
 * @return {{
 *   id: number|null,
 *   showBanner: boolean,
 *   scheduleSave: (editorHtml: string) => void,
 *   resume: () => void,
 *   discard: () => Promise<void>,
 *   forget: () => void,
 * }} The draft ID to publish, the resume banner state, and draft actions.
 */
export default function useStatusDraft( editorRef, setHtml ) {
	const draftTimer = useRef( null );
	const [ draftId, setDraftId ] = useState( null );
	const [ draftBanner, setDraftBanner ] = useState( false );
	const [ draftPost, setDraftPost ] = useState( null );

	useEffect( () => {
		getDraft()
			.then( ( draft ) => {
				if ( draft && draft.format !== 'image' ) {
					setDraftPost( draft );
					setDraftBanner( true );
				}
			} )
			.catch( () => {} );
	}, [] );

	/**
	 * Schedule a debounced draft save whenever content changes.
	 * @param {string} editorHtml
	 */
	function scheduleSave( editorHtml ) {
		clearTimeout( draftTimer.current );
		draftTimer.current = setTimeout( async () => {
			const content = buildStatusContent( editorHtml );
			if ( ! content ) {
				return;
			}
			try {
				if ( draftId ) {
					await updatePost( draftId, { content, status: 'draft' } );
				} else {
					const newDraft = await createPost( {
						title: '',
						content,
						status: 'draft',
						format: 'status',
						meta: { [ QUICKPOSTR_POST_META ]: '1' },
					} );
					setDraftId( newDraft.id );
				}
			} catch ( _ ) {
				// Silent: draft save failures don't interrupt the user.
			}
		}, DRAFT_SAVE_DELAY );
	}

	function resume() {
		// Stored as paragraph blocks; the editor wants flat inline HTML.
		const raw = statusContentToEditorHtml( draftPost?.content?.raw ?? '' );
		setDraftId( draftPost.id );
		setHtml( raw );
		if ( editorRef.current ) {
			editorRef.current.innerHTML = raw;
		}
		setDraftBanner( false );
		setDraftPost( null );
		editorRef.current?.focus();
	}

	async function discard() {
		setDraftBanner( false );
		if ( draftPost?.id ) {
			try {
				await discardDraft( draftPost.id );
			} catch ( _ ) {}
		}
		setDraftPost( null );
	}

	// After a publish: cancel any pending save and stop tracking the draft,
	// which is now the published post.
	function forget() {
		clearTimeout( draftTimer.current );
		setDraftId( null );
	}

	return {
		id: draftId,
		showBanner: draftBanner,
		scheduleSave,
		resume,
		discard,
		forget,
	};
}
