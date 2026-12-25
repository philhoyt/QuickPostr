import ExtensionErrorBoundary from './ExtensionErrorBoundary.jsx';
import { valueFor } from './extensions/collect.js';

/**
 * One companion chip for the meta bar.
 *
 * The chip gets the same open/close contract as the built-ins, keyed
 * `ext:<name>` in the composer's single-open-chip state, so opening one
 * closes whatever else was open. Renders nothing for an extension with no
 * chip, or one that does not support the current mode.
 *
 * @param {Object}                                 props
 * @param {Object}                                 props.extension   The extension this chip belongs to.
 * @param {Object[]}                               props.extensions  Registry list, already sorted.
 * @param {Object}                                 props.extValues   Values keyed by extension name.
 * @param {(name: string, value: unknown) => void} props.setExtValue
 * @param {string|null}                            props.openChip    The composer's open chip key.
 * @param {(key: string) => void}                  props.toggleChip
 * @param {Object}                                 props.context     Shared composer context.
 * @param {Object}                                 props.configs     quickpostrConfig.extensions.
 */
export default function ExtensionChip( {
	extension,
	extensions,
	extValues,
	setExtValue,
	openChip,
	toggleChip,
	context,
	configs,
} ) {
	const Chip = extension.chip;
	if ( ! Chip || ! extension.modes.includes( context.mode ) ) {
		return null;
	}
	const key = `ext:${ extension.name }`;
	return (
		<ExtensionErrorBoundary name={ extension.name }>
			<Chip
				value={ valueFor( extensions, extValues, extension.name ) }
				setValue={ ( value ) => setExtValue( extension.name, value ) }
				isOpen={ openChip === key }
				onToggle={ () => toggleChip( key ) }
				context={ context }
				config={ configs?.[ extension.name ] ?? {} }
			/>
		</ExtensionErrorBoundary>
	);
}
