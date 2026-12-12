import { __, sprintf } from '@wordpress/i18n';

/**
 * TermPicker's suggestion listbox: the "Popular" header, the navigable
 * options (terms plus an optional "Create" row) and the status rows.
 *
 * @param {Object}                      props
 * @param {string}                      props.listId       Listbox id the combobox controls.
 * @param {{current: HTMLElement|null}} props.listRef      Ref used to scroll the active option into view.
 * @param {string}                      props.label        Accessible name of the listbox.
 * @param {boolean}                     props.showPopular  Whether the popular terms are listed.
 * @param {Array<Object>}               props.options      Rows from deriveOptions().
 * @param {number}                      props.active       Highlighted index, or -1.
 * @param {string}                      props.typed        Trimmed input, for the "Create" row.
 * @param {boolean}                     props.searching    Whether a search is pending.
 * @param {boolean}                     props.creating     Whether a term is being created.
 * @param {boolean}                     props.alreadyAdded Whether the typed term is already selected.
 * @param {(index: number) => string}   props.optionId     Builds an option's element id.
 * @param {(index: number) => void}     props.onActivate   Choose an option.
 * @param {(index: number) => void}     props.onHighlight  Highlight an option.
 */
export default function TermListbox( {
	listId,
	listRef,
	label,
	showPopular,
	options,
	active,
	typed,
	searching,
	creating,
	alreadyAdded,
	optionId,
	onActivate,
	onHighlight,
} ) {
	return (
		<ul
			id={ listId }
			ref={ listRef }
			className={ `qp-tag-input__suggestions${
				showPopular ? ' qp-tag-input__suggestions--popular' : ''
			}` }
			role="listbox"
			aria-label={ label }
		>
			{ showPopular && (
				<li
					className="qp-tag-input__suggestion-header"
					role="presentation"
				>
					{ __( 'Popular', 'quickpostr' ) }
				</li>
			) }
			{ options.map( ( option, index ) => {
				const isActive = index === active;
				const className = [
					'qp-tag-input__suggestion',
					option.type === 'create'
						? 'qp-tag-input__suggestion--create'
						: '',
					isActive ? 'qp-tag-input__suggestion--active' : '',
				]
					.filter( Boolean )
					.join( ' ' );
				return (
					<li
						key={
							option.type === 'create' ? 'create' : option.term.id
						}
						id={ optionId( index ) }
						data-option
						role="option"
						aria-selected={ isActive }
						className={ className }
						onMouseDown={ () => onActivate( index ) }
						onMouseEnter={ () => onHighlight( index ) }
					>
						{ option.type === 'create'
							? sprintf(
									/* translators: %s: the term name typed by the user */
									__( 'Create "%s"', 'quickpostr' ),
									typed
								)
							: option.term.name }
					</li>
				);
			} ) }
			{ searching && ! showPopular && (
				<li
					className="qp-tag-input__suggestion qp-tag-input__suggestion--status"
					role="presentation"
				>
					{ __( 'Searching…', 'quickpostr' ) }
				</li>
			) }
			{ creating && (
				<li
					className="qp-tag-input__suggestion qp-tag-input__suggestion--status"
					role="presentation"
				>
					{ __( 'Creating…', 'quickpostr' ) }
				</li>
			) }
			{ alreadyAdded && (
				<li
					className="qp-tag-input__suggestion qp-tag-input__suggestion--already"
					role="presentation"
				>
					{ __( 'Already added', 'quickpostr' ) }
				</li>
			) }
		</ul>
	);
}
