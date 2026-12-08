/**
 * QuickPostr Test Extension: the JS half of the E2E fixture companion.
 *
 * Written against the wp.element global with createElement rather than JSX so
 * it ships unbuilt. It registers one extension with both slots: a chip that
 * edits a note and a tray that echoes the note and the body text length, so
 * one fixture exercises the shared value and the composer context.
 *
 * @param {Object} wp The WordPress global.
 */
( function ( wp ) {
	const { createElement: el, useId } = wp.element;

	function NoteChip( {
		value,
		setValue,
		isOpen,
		onToggle,
		context,
		config,
	} ) {
		const panelId = useId();
		const label = value ? value : 'Note';

		return el(
			'div',
			{
				className:
					'qp-chip qp-chip--note' +
					( isOpen ? ' qp-chip--open' : '' ),
				'data-testid': 'qp-test-note-chip',
			},
			el(
				'div',
				{ className: 'qp-chip__header' },
				el(
					'button',
					{
						type: 'button',
						className:
							'qp-chip__toggle' +
							( value ? ' qp-chip__toggle--set' : '' ),
						onClick: onToggle,
						'aria-expanded': isOpen,
						'aria-controls': panelId,
						'aria-label': value
							? 'Note: ' + value + '. Change it.'
							: 'Add note',
						disabled: context.busy,
					},
					el( 'span', { className: 'qp-chip__label' }, label )
				)
			),
			isOpen &&
				el(
					'div',
					{ className: 'qp-chip__panel', id: panelId },
					el( 'input', {
						type: 'text',
						className: 'qp-test-note__input',
						'aria-label': 'Note',
						placeholder: config.placeholder,
						value: value ?? '',
						onChange: ( event ) => setValue( event.target.value ),
					} )
				)
		);
	}

	function NoteTray( { value, context } ) {
		return el(
			'p',
			{
				className: 'qp-test-note__tray',
				'data-testid': 'qp-test-note-tray',
			},
			'Note: ' +
				( value ? value : '(none)' ) +
				' · ' +
				context.text.length +
				' chars'
		);
	}

	window.quickpostr.registerExtension( 'note', {
		label: 'Note',
		priority: 40,
		initialValue: () => '',
		chip: NoteChip,
		tray: NoteTray,
	} );
} )( window.wp );
