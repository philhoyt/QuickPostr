import { useState, useEffect, useRef, useId } from '@wordpress/element';
import { deriveOptions, stepIndex } from './termOptions.js';
import TermListbox from './TermListbox.jsx';
import useTermSearch from '../hooks/useTermSearch.js';

/**
 * Typeahead picker for one flat taxonomy, with inline term creation.
 *
 * Tags and categories behave identically — the only differences are which REST
 * endpoints they hit and what the labels say — so both are this component with
 * different props rather than two copies of the same 160 lines.
 *
 * Selected ids are owned by the caller; the id → name map is resolved here,
 * from whatever the user picks plus a lookup for ids that arrive pre-selected
 * (the default category, or an existing post's terms).
 *
 * Keyboard: the input is a combobox following the ARIA pattern — Down/Up move
 * through the list, Home/End jump to its ends, Enter takes the highlighted
 * option, Escape closes. Creating a term is always an explicit choice: Enter
 * with nothing highlighted commits only an exact existing match, never a new
 * term, because a typo followed by Enter used to add one permanently.
 *
 * Props:
 *   selected  {number[]}          — selected term ids
 *   onChange  (ids: number[]) => void
 *   api       { search, create, get, getPopular } — the taxonomy's REST calls
 *   labels    { label, placeholder, removeLabel } — removeLabel takes the
 *             term name and returns the remove button's accessible name, so
 *             the printf literal stays with its __() call per taxonomy
 *   chipModifier {string}         — extra class for the selected-term chips
 * @param {Object}                  root0
 * @param {number[]}                root0.selected
 * @param {(ids: number[]) => void} root0.onChange
 * @param {Object}                  root0.api
 * @param {Object}                  root0.labels
 * @param {string}                  root0.chipModifier
 */
export default function TermPicker( {
	selected,
	onChange,
	api,
	labels,
	chipModifier = '',
} ) {
	const [ input, setInput ] = useState( '' );
	const [ names, setNames ] = useState( {} ); // id → name
	const [ open, setOpen ] = useState( false );
	const [ creating, setCreating ] = useState( false );
	const [ popular, setPopular ] = useState( [] );
	const [ activeIndex, setActiveIndex ] = useState( -1 );

	const wrapperRef = useRef( null );
	const inputRef = useRef( null );
	const listRef = useRef( null );

	const inputId = useId();
	const listId = useId();

	const { search, create, get, getPopular } = api;
	const { suggestions, searching, searchFor, clearSuggestions } =
		useTermSearch( search );

	// Fetch the popular terms once on mount.
	useEffect( () => {
		getPopular()
			.then( ( results ) => setPopular( results ) )
			.catch( () => {} );
	}, [ getPopular ] );

	// Resolve names for any pre-selected ids.
	useEffect( () => {
		selected.forEach( ( id ) => {
			if ( ! names[ id ] ) {
				get( id )
					.then( ( term ) =>
						setNames( ( prev ) => ( {
							...prev,
							[ term.id ]: term.name,
						} ) )
					)
					.catch( () => {} );
			}
		} );
	}, [ selected ] ); // eslint-disable-line react-hooks/exhaustive-deps

	// Close the dropdown on an outside click. Clicking the sibling picker counts
	// as outside, so only one list is ever open.
	useEffect( () => {
		function handleClick( event ) {
			if (
				wrapperRef.current &&
				! wrapperRef.current.contains( event.target )
			) {
				close();
			}
		}
		document.addEventListener( 'mousedown', handleClick );
		return () => document.removeEventListener( 'mousedown', handleClick );
	}, [] );

	// ── What the list shows ───────────────────────────────────────────────────

	const { typed, showPopular, exactMatch, alreadyAdded, options, hasRows } =
		deriveOptions( {
			input,
			popular,
			suggestions,
			selected,
			names,
			searching,
		} );
	const listOpen = open && hasRows;
	// Guards the gap between a keystroke shrinking the list and the next render.
	const active = activeIndex < options.length ? activeIndex : -1;

	// Keep the highlighted option in view when arrowing past the visible edge.
	useEffect( () => {
		if ( active < 0 ) {
			return;
		}
		listRef.current
			?.querySelectorAll( '[data-option]' )
			[ active ]?.scrollIntoView( { block: 'nearest' } );
	}, [ active ] );

	// ── Actions ───────────────────────────────────────────────────────────────

	function close() {
		setOpen( false );
		setActiveIndex( -1 );
	}

	function handleFocus() {
		setOpen( true );
	}

	function handleInput( event ) {
		const value = event.target.value;
		setInput( value );
		setOpen( true );
		setActiveIndex( -1 );
		searchFor( value );
	}

	function addTerm( term ) {
		if ( ! selected.includes( term.id ) ) {
			setNames( ( prev ) => ( { ...prev, [ term.id ]: term.name } ) );
			onChange( [ ...selected, term.id ] );
		}
		setInput( '' );
		clearSuggestions();
		close();
		setTimeout( () => inputRef.current?.focus(), 0 );
	}

	async function handleCreate( name ) {
		if ( creating ) {
			return;
		}
		setCreating( true );
		try {
			addTerm( await create( name ) );
		} catch ( _ ) {
		} finally {
			setCreating( false );
		}
	}

	function activate( index ) {
		const option = options[ index ];
		if ( ! option ) {
			return;
		}
		if ( option.type === 'create' ) {
			handleCreate( typed );
		} else {
			addTerm( option.term );
		}
	}

	// Down/Up step through the list, wrapping; the first press only opens it.
	function moveActive( step ) {
		if ( ! listOpen ) {
			setOpen( true );
			return;
		}
		if ( options.length === 0 ) {
			return;
		}
		setActiveIndex( ( current ) =>
			stepIndex( current, step, options.length )
		);
	}

	function jumpTo( event, index ) {
		if ( listOpen && options.length > 0 ) {
			event.preventDefault();
			setActiveIndex( index );
		}
	}

	function handleEnter( event ) {
		// Checked before anything else: arrowing through the popular list and
		// pressing Enter has to work with the field empty.
		if ( active >= 0 ) {
			event.preventDefault();
			activate( active );
			return;
		}
		if ( ! typed ) {
			return;
		}
		// Nothing highlighted: commit an exact existing match, but never
		// create. A new term takes choosing the "Create" row.
		if ( exactMatch && ! selected.includes( exactMatch.id ) ) {
			event.preventDefault();
			addTerm( exactMatch );
		}
	}

	function handleKeyDown( event ) {
		switch ( event.key ) {
			case 'ArrowDown':
				event.preventDefault();
				moveActive( 1 );
				break;
			case 'ArrowUp':
				event.preventDefault();
				moveActive( -1 );
				break;
			case 'Home':
				jumpTo( event, 0 );
				break;
			case 'End':
				jumpTo( event, options.length - 1 );
				break;
			case 'Escape':
				if ( open ) {
					event.stopPropagation();
					close();
				}
				break;
			case 'Enter':
				handleEnter( event );
				break;
			default:
				break;
		}
	}

	function removeTerm( id ) {
		onChange( selected.filter( ( termId ) => termId !== id ) );
		// The remove button unmounts with its chip; park focus on the combobox
		// the same way addTerm() does.
		setTimeout( () => inputRef.current?.focus(), 0 );
	}

	const optionId = ( index ) => `${ listId }-option-${ index }`;

	return (
		<div className="qp-tag-input__field" ref={ wrapperRef }>
			<label className="qp-tag-input__label" htmlFor={ inputId }>
				{ labels.label }
			</label>
			<div className="qp-tag-input__tags">
				{ selected.map( ( id ) => (
					<span
						key={ id }
						className={ `qp-tag-input__tag${ chipModifier }` }
					>
						{ names[ id ] ?? `#${ id }` }
						<button
							type="button"
							className="qp-tag-input__tag-remove"
							aria-label={ labels.removeLabel(
								names[ id ] ?? id
							) }
							onClick={ () => removeTerm( id ) }
						>
							×
						</button>
					</span>
				) ) }
				<div className="qp-tag-input__search-wrap">
					<input
						id={ inputId }
						ref={ inputRef }
						type="text"
						className="qp-tag-input__search"
						value={ input }
						onChange={ handleInput }
						onKeyDown={ handleKeyDown }
						onFocus={ handleFocus }
						onBlur={ close }
						placeholder={ labels.placeholder }
						role="combobox"
						aria-autocomplete="list"
						aria-expanded={ listOpen }
						aria-controls={ listId }
						aria-activedescendant={
							active >= 0 ? optionId( active ) : undefined
						}
						disabled={ creating }
					/>
					{ listOpen && (
						<TermListbox
							listId={ listId }
							listRef={ listRef }
							label={ labels.label }
							showPopular={ showPopular }
							options={ options }
							active={ active }
							typed={ typed }
							searching={ searching }
							creating={ creating }
							alreadyAdded={ alreadyAdded }
							optionId={ optionId }
							onActivate={ activate }
							onHighlight={ setActiveIndex }
						/>
					) }
				</div>
			</div>
		</div>
	);
}
