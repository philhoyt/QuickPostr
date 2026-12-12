import { useId, useRef } from '@wordpress/element';
import { __, sprintf } from '@wordpress/i18n';
import MetaChip from './MetaChip.jsx';

/**
 * Optional post title, as a chip in the composer's meta bar.
 *
 * The chip label doubles as the title preview the old inline field provided:
 * with no override it shows the title QuickPostr would generate, updating live
 * as the content changes. Type in the panel and you override that.
 *
 * An empty value means "no override" — the composer sends an empty title and
 * QuickPostr_Rest lets PHP generate the canonical one, exactly as before.
 *
 * Props:
 *   value     {string}   — the user's override, '' when untouched
 *   onChange  (value: string) => void
 *   autoTitle {string}   — what PHP will generate if the user types nothing
 *   disabled  {boolean}
 *   isOpen    {boolean}  — whether this chip's panel is the open one
 *   onToggle  () => void
 * @param {Object}                  root0
 * @param {string}                  root0.value
 * @param {(value: string) => void} root0.onChange
 * @param {string}                  root0.autoTitle
 * @param {boolean}                 root0.disabled
 * @param {boolean}                 root0.isOpen
 * @param {() => void}              root0.onToggle
 */
export default function TitleChip( {
	value,
	onChange,
	autoTitle,
	disabled = false,
	isOpen = false,
	onToggle,
} ) {
	const inputId = useId();
	const inputRef = useRef( null );
	const toggleRef = useRef( null );

	function handleClear() {
		onChange( '' );
		toggleRef.current?.focus();
	}

	const hasOverride = !! value.trim();
	const label = value.trim() || autoTitle || __( 'Title', 'quickpostr' );

	return (
		<MetaChip
			modifier="title"
			isOpen={ isOpen }
			onToggle={ onToggle }
			disabled={ disabled }
			isSet={ hasOverride }
			label={ label }
			toggleLabel={
				hasOverride
					? sprintf(
							/* translators: %s: the post title the user typed. */
							__( 'Post title: %s. Change it.', 'quickpostr' ),
							label
						)
					: sprintf(
							/* translators: %s: the visible title, generated from the post. */
							__(
								'%s. Add a post title (optional)',
								'quickpostr'
							),
							label
						)
			}
			icon={ <path d="M4 7h16M4 12h10M4 17h7" /> }
			clearLabel={ __( 'Use the automatic title', 'quickpostr' ) }
			onClear={ handleClear }
			toggleRef={ toggleRef }
			focusRef={ inputRef }
			closeOnFieldEnter
		>
			<label className="qp-chip__panel-label" htmlFor={ inputId }>
				{ __( 'Post title (optional)', 'quickpostr' ) }
			</label>
			<div className="qp-chip__panel-row">
				<input
					id={ inputId }
					ref={ inputRef }
					type="text"
					className="qp-title-chip__input"
					value={ value }
					disabled={ disabled }
					maxLength={ 200 }
					onChange={ ( event ) => onChange( event.target.value ) }
					placeholder={
						autoTitle ||
						__( 'Add a title (optional)', 'quickpostr' )
					}
				/>
				{ hasOverride && (
					<button
						type="button"
						className="qp-chip__panel-action"
						onClick={ handleClear }
					>
						{ __( 'Use auto title', 'quickpostr' ) }
					</button>
				) }
			</div>
			<p className="qp-chip__hint">
				{ __(
					'Leave this empty and QuickPostr names the post for you.',
					'quickpostr'
				) }
			</p>
		</MetaChip>
	);
}
