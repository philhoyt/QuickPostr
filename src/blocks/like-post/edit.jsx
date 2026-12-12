import { useBlockProps } from '@wordpress/block-editor';
import { __ } from '@wordpress/i18n';

/**
 * Editor preview for quickpostr/like-post.
 * Shows a disabled heart button with zero count — the real UI renders on the front end.
 */
export default function Edit() {
	return (
		<div { ...useBlockProps() }>
			<button type="button" className="qp-like-post__button" disabled>
				<svg
					xmlns="http://www.w3.org/2000/svg"
					viewBox="0 0 24 24"
					fill="none"
					stroke="currentColor"
					strokeWidth="2"
					strokeLinecap="round"
					strokeLinejoin="round"
					aria-hidden="true"
					className="qp-like-post__icon"
				>
					<path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
				</svg>
				<span className="qp-like-post__label">
					{ __( 'Like this post', 'quickpostr' ) }
				</span>
				<span className="qp-like-post__count">0</span>
			</button>
		</div>
	);
}
