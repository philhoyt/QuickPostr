import ExtensionErrorBoundary from './ExtensionErrorBoundary.jsx';
import { valueFor } from './extensions/collect.js';

/**
 * Companion trays: full-width rows between the meta bar and the body.
 *
 * A tray is always visible, so it gets the chip's props minus the open/close
 * pair. Nothing renders, not even the row, unless some extension active in
 * this mode has a tray; the composer must look unchanged without companions.
 *
 * @param {Object}                                 props
 * @param {Object[]}                               props.extensions  Registry list, already sorted.
 * @param {Object}                                 props.extValues   Values keyed by extension name.
 * @param {(name: string, value: unknown) => void} props.setExtValue
 * @param {Object}                                 props.context     Shared composer context.
 * @param {Object}                                 props.configs     quickpostrConfig.extensions.
 * @param {boolean}                                props.hidden      True while the scheduled notice replaces the body.
 */
export default function ExtensionTray( {
	extensions,
	extValues,
	setExtValue,
	context,
	configs,
	hidden,
} ) {
	const active = extensions.filter(
		( extension ) =>
			extension.tray && extension.modes.includes( context.mode )
	);
	if ( ! active.length ) {
		return null;
	}

	return (
		<div className="qp-composer__tray" hidden={ hidden }>
			{ active.map( ( extension ) => {
				const Tray = extension.tray;
				return (
					<ExtensionErrorBoundary
						key={ extension.name }
						name={ extension.name }
					>
						<Tray
							value={ valueFor(
								extensions,
								extValues,
								extension.name
							) }
							setValue={ ( value ) =>
								setExtValue( extension.name, value )
							}
							context={ context }
							config={ configs?.[ extension.name ] ?? {} }
						/>
					</ExtensionErrorBoundary>
				);
			} ) }
		</div>
	);
}
