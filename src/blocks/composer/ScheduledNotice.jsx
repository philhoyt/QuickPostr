/**
 * Shown in place of the composer when WordPress scheduled the post rather
 * than publishing it, since a scheduled post will not appear in the theme's
 * Query Loop yet.
 */
import { useEffect, useRef } from '@wordpress/element';
import { __, sprintf } from '@wordpress/i18n';
import { formatForDisplay } from './postDate.js';

/**
 * @param {Object}     props
 * @param {Object}     props.post           The scheduled post.
 * @param {() => void} props.onWriteAnother Dismisses the notice.
 */
export default function ScheduledNotice( { post, onWriteAnother } ) {
	const ref = useRef( null );

	// Move focus to the notice so the outcome is announced rather than silently
	// replacing the composer.
	useEffect( () => {
		ref.current?.focus();
	}, [ post ] );

	return (
		<div
			className="qp-composer-scheduled"
			role="status"
			ref={ ref }
			tabIndex={ -1 }
		>
			<p className="qp-composer-scheduled__text">
				{ sprintf(
					/* translators: %s: the date and time the post is scheduled for. */
					__( 'Scheduled for %s.', 'quickpostr' ),
					formatForDisplay( post.date )
				) }
			</p>
			<button
				type="button"
				className="qp-composer-scheduled__again"
				onClick={ onWriteAnother }
			>
				{ __( 'Write another', 'quickpostr' ) }
			</button>
		</div>
	);
}
