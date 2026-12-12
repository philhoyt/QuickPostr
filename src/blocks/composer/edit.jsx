/**
 * Block editor preview for the QuickPostr Composer block.
 *
 * Renders a static, non-interactive mockup with InspectorControls for the
 * block attributes. The real composer only runs on the front end.
 */
import { useBlockProps, InspectorControls } from '@wordpress/block-editor';
import {
	PanelBody,
	RadioControl,
	TextControl,
	Notice,
} from '@wordpress/components';
import { __ } from '@wordpress/i18n';
import { getModes } from './modes.js';

const MODES = getModes();

/**
 * Mockup of the empty upload area for a media mode.
 *
 * @param {Object} props
 * @param {string} props.label Prompt text.
 */
function UploadZonePreview( { label } ) {
	return (
		<div className="quickpostr-composer-preview__upload-zone">
			<span>+</span>
			<span>{ label }</span>
		</div>
	);
}

/**
 * Mockup of the body of each mode's composer, keyed by mode value.
 */
const PREVIEWS = {
	status: ( { placeholderText } ) => (
		<div className="quickpostr-composer-preview__textarea">
			{ placeholderText }
		</div>
	),
	photo: () => (
		<UploadZonePreview label={ __( 'Tap to add a photo', 'quickpostr' ) } />
	),
	video: () => (
		<UploadZonePreview label={ __( 'Tap to add a video', 'quickpostr' ) } />
	),
	link: () => (
		<div className="quickpostr-composer-preview__textarea">
			{ __( 'Paste a URL…', 'quickpostr' ) }
		</div>
	),
};

/**
 * Inspector panel for the block attributes.
 *
 * @param {Object}                  props
 * @param {Object}                  props.attributes
 * @param {(attrs: Object) => void} props.setAttributes
 */
function ComposerSettingsPanel( { attributes, setAttributes } ) {
	const { defaultMode, placeholderText } = attributes;

	return (
		<InspectorControls>
			<PanelBody title={ __( 'Composer Settings', 'quickpostr' ) }>
				<RadioControl
					label={ __( 'Default Mode', 'quickpostr' ) }
					selected={ defaultMode }
					options={ MODES }
					onChange={ ( value ) =>
						setAttributes( { defaultMode: value } )
					}
				/>
				<TextControl
					label={ __( 'Placeholder Text', 'quickpostr' ) }
					value={ placeholderText }
					onChange={ ( value ) =>
						setAttributes( { placeholderText: value } )
					}
				/>
			</PanelBody>
		</InspectorControls>
	);
}

export default function Edit( { attributes, setAttributes } ) {
	const { defaultMode, placeholderText } = attributes;
	const blockProps = useBlockProps( {
		className: 'quickpostr-composer-preview',
	} );
	const Preview = PREVIEWS[ defaultMode ];

	return (
		<>
			<ComposerSettingsPanel
				attributes={ attributes }
				setAttributes={ setAttributes }
			/>

			<div { ...blockProps }>
				<Notice
					status="info"
					isDismissible={ false }
					className="quickpostr-composer-preview__notice"
				>
					{ __(
						'QuickPostr Composer — front-end only. Logged-in users with posting capability will see the composer here.',
						'quickpostr'
					) }
				</Notice>

				<div
					className="quickpostr-composer-preview__shell"
					aria-hidden="true"
				>
					<div className="quickpostr-composer-preview__mode-bar">
						{ MODES.map( ( { value, label } ) => (
							<span
								key={ value }
								className={ `quickpostr-composer-preview__mode-btn${
									defaultMode === value ? ' is-active' : ''
								}` }
							>
								{ label }
							</span>
						) ) }
					</div>

					{ Preview && (
						<Preview placeholderText={ placeholderText } />
					) }

					<div className="quickpostr-composer-preview__footer">
						<span className="quickpostr-composer-preview__submit">
							{ __( 'Post', 'quickpostr' ) }
						</span>
					</div>
				</div>
			</div>
		</>
	);
}
