import { useId, useEffect } from '@wordpress/element';

/**
 * Shared shell for the composer's meta-bar chips (title, date, location).
 *
 * Renders the header (toggle with icon and label, plus an optional clear
 * button) and, while open, the panel around `children`. It also owns the
 * behaviour every chip shares: focus moves to `focusRef` as the panel opens,
 * and Escape closes the panel and hands focus back to the toggle.
 *
 * The chip creates `toggleRef` and `focusRef` itself, because its own panel
 * actions (clear, commit) also return focus to the toggle.
 *
 * @param {Object}                      props
 * @param {string}                      props.modifier            BEM modifier: `qp-chip--{modifier}`.
 * @param {boolean}                     props.isOpen              Whether this chip's panel is the open one.
 * @param {() => void}                  props.onToggle            Ask the composer to open/close this chip.
 * @param {() => void}                  [props.onToggleClick]     Toggle click handler; defaults to onToggle.
 * @param {boolean}                     [props.disabled]          Disable the toggle.
 * @param {boolean}                     props.isSet               Whether the chip holds a value.
 * @param {string}                      props.label               Visible chip label.
 * @param {string}                      props.toggleLabel         Accessible name of the toggle.
 * @param {import('react').ReactNode}   props.icon                SVG shapes drawn inside the 24x24 icon.
 * @param {string}                      [props.clearLabel]        Accessible name of the clear button.
 * @param {() => void}                  [props.onClear]           Clear handler; the button shows when isSet.
 * @param {{current: HTMLElement|null}} props.toggleRef           Ref attached to the toggle button.
 * @param {{current: HTMLElement|null}} props.focusRef            Field focused as the panel opens.
 * @param {boolean}                     [props.closeOnFieldEnter] Enter in the focusRef field closes the panel.
 * @param {import('react').ReactNode}   props.children            Panel body.
 */
export default function MetaChip( {
	modifier,
	isOpen,
	onToggle,
	onToggleClick,
	disabled,
	isSet,
	label,
	toggleLabel,
	icon,
	clearLabel,
	onClear,
	toggleRef,
	focusRef,
	closeOnFieldEnter = false,
	children,
} ) {
	const panelId = useId();

	// Keyed on `isOpen` alone: re-running it while the user types would pull
	// the caret back (for a datetime input, to its first segment) on every
	// keystroke.
	useEffect( () => {
		if ( isOpen ) {
			focusRef.current?.focus();
		}
	}, [ isOpen ] ); // eslint-disable-line react-hooks/exhaustive-deps

	function close() {
		onToggle?.();
		toggleRef.current?.focus();
	}

	function handleKeyDown( event ) {
		// Escape closes the panel without discarding what was already committed.
		if ( event.key === 'Escape' && isOpen ) {
			event.stopPropagation();
			close();
		}
		// The chips sit outside the composer's form, so Enter has nothing to
		// submit; a chip can opt in to treating it as "done editing". Scoped to
		// the field: on the toggle itself, Enter is already a click, and closing
		// here would let that click reopen the panel straight away.
		if (
			closeOnFieldEnter &&
			event.key === 'Enter' &&
			isOpen &&
			event.target === focusRef.current
		) {
			event.preventDefault();
			close();
		}
	}

	return (
		<div
			className={ `qp-chip qp-chip--${ modifier }${
				isOpen ? ' qp-chip--open' : ''
			}` }
			role="presentation"
			onKeyDown={ handleKeyDown }
		>
			<div className="qp-chip__header">
				<button
					type="button"
					ref={ toggleRef }
					className={ `qp-chip__toggle${
						isSet ? ' qp-chip__toggle--set' : ''
					}` }
					onClick={ onToggleClick ?? onToggle }
					disabled={ disabled }
					aria-expanded={ isOpen }
					aria-controls={ panelId }
					aria-label={ toggleLabel }
				>
					<svg
						className="qp-chip__icon qp-chip__icon--svg"
						aria-hidden="true"
						xmlns="http://www.w3.org/2000/svg"
						viewBox="0 0 24 24"
						fill="none"
						stroke="currentColor"
						strokeWidth="2"
					>
						{ icon }
					</svg>
					<span className="qp-chip__label">{ label }</span>
				</button>
				{ isSet && onClear && (
					<button
						type="button"
						className="qp-chip__clear"
						onClick={ onClear }
						aria-label={ clearLabel }
					>
						&#x2715;
					</button>
				) }
			</div>

			{ isOpen && (
				<div className="qp-chip__panel" id={ panelId }>
					{ children }
				</div>
			) }
		</div>
	);
}
