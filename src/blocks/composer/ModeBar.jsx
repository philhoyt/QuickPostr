/**
 * The Status / Photo / Video / Link toggle buttons above the composer.
 */
import { __ } from '@wordpress/i18n';
import { getModes } from './modes.js';

/**
 * @param {Object}                 props
 * @param {string}                 props.mode     The active mode.
 * @param {(mode: string) => void} props.onSelect Called with the chosen mode.
 */
export default function ModeBar( { mode, onSelect } ) {
	return (
		<div
			className="qp-composer__mode-bar"
			role="group"
			aria-label={ __( 'Post type', 'quickpostr' ) }
		>
			{ getModes().map( ( { value, label } ) => (
				<button
					key={ value }
					aria-pressed={ mode === value }
					className={ `qp-composer__mode-btn${
						mode === value ? ' qp-composer__mode-btn--active' : ''
					}` }
					onClick={ () => onSelect( value ) }
					type="button"
				>
					{ label }
				</button>
			) ) }
		</div>
	);
}
