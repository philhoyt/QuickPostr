/**
 * Put the meta bar's chips in the site's saved order.
 *
 * Keys the saved order names come first, in that order. The rest keep the
 * order they were given in (built-ins, then extensions by priority), so with
 * nothing saved the bar looks exactly as it did before the setting existed.
 *
 * @param {{ key: string }[]} chips Chips in their default order.
 * @param {unknown}           order Saved chip keys, from quickpostrConfig.chipOrder.
 * @return {{ key: string }[]} A new, sorted array.
 */
export function orderChips( chips, order ) {
	const saved = Array.isArray( order ) ? order : [];
	const rank = ( chip, index ) => {
		const position = saved.indexOf( chip.key );
		return position === -1 ? saved.length + index : position;
	};

	return chips
		.map( ( chip, index ) => ( { chip, rank: rank( chip, index ) } ) )
		.sort( ( a, b ) => a.rank - b.rank )
		.map( ( entry ) => entry.chip );
}
