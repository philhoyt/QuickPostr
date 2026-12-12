/**
 * Pure helpers behind TermPicker's suggestion list.
 */

/**
 * Characters typed before the list switches from popular terms to a search.
 */
export const MIN_SEARCH_CHARS = 2;

/**
 * Work out what the suggestion list shows for the current input.
 *
 * Below the search threshold the list is the popular terms, narrowed by
 * whatever has been typed so far — otherwise a single character left the full
 * unfiltered list sitting there.
 *
 * @param {Object}                 state
 * @param {string}                 state.input       Raw field value.
 * @param {Array<Object>}          state.popular     Popular terms ({ id, name }).
 * @param {Array<Object>}          state.suggestions Search results ({ id, name }).
 * @param {number[]}               state.selected    Selected term ids.
 * @param {Object<number, string>} state.names       Known id → name map.
 * @param {boolean}                state.searching   Whether a search is pending.
 * @return {{typed: string, showPopular: boolean, exactMatch: (Object|null|undefined), alreadyAdded: boolean, options: Array<Object>, hasRows: boolean}} What to render.
 */
export function deriveOptions( {
	input,
	popular,
	suggestions,
	selected,
	names,
	searching,
} ) {
	const typed = input.trim();
	const typedLc = typed.toLowerCase();

	const showPopular = typed.length < MIN_SEARCH_CHARS;
	const source = showPopular
		? popular.filter( ( term ) =>
				term.name.toLowerCase().includes( typedLc )
			)
		: suggestions;
	const available = source.filter(
		( term ) => ! selected.includes( term.id )
	);

	const exactMatch = showPopular
		? null
		: suggestions.find( ( term ) => term.name.toLowerCase() === typedLc );
	const alreadyAdded =
		! showPopular &&
		( exactMatch
			? selected.includes( exactMatch.id )
			: Object.values( names ).some(
					( name ) => name.toLowerCase() === typedLc
				) );
	const canCreate =
		! showPopular && ! searching && ! alreadyAdded && ! exactMatch;

	// The navigable rows, in render order. The header and the "Already added"
	// notice are not in here — neither can be chosen.
	const options = [
		...available.map( ( term ) => ( { type: 'term', term } ) ),
		...( canCreate ? [ { type: 'create' } ] : [] ),
	];

	const hasRows =
		options.length > 0 ||
		( ! showPopular && ( alreadyAdded || searching ) );

	return { typed, showPopular, exactMatch, alreadyAdded, options, hasRows };
}

/**
 * Step the highlighted option, wrapping at both ends. With nothing
 * highlighted, Down lands on the first option and Up on the last.
 *
 * @param {number} current Highlighted index, or -1 for none.
 * @param {number} step    1 for down, -1 for up.
 * @param {number} length  Number of options (at least 1).
 * @return {number} The new index.
 */
export function stepIndex( current, step, length ) {
	const next = ( current < 0 ? -1 : current ) + step;
	if ( next < 0 ) {
		return length - 1;
	}
	if ( next >= length ) {
		return 0;
	}
	return next;
}
