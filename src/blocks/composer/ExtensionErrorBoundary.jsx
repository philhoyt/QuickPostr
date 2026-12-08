import { Component } from '@wordpress/element';

/**
 * Keeps a companion's render error inside the companion.
 *
 * The composer is the capture tool and losing a post is the worst outcome, so
 * a chip or tray that throws renders nothing and logs, and everything around
 * it keeps working. Event handlers and async work are not covered here; those
 * are the companion's to guard.
 */
export default class ExtensionErrorBoundary extends Component {
	constructor( props ) {
		super( props );
		this.state = { failed: false };
	}

	static getDerivedStateFromError() {
		return { failed: true };
	}

	componentDidCatch( error ) {
		// eslint-disable-next-line no-console
		console.error(
			`QuickPostr: extension "${ this.props.name }" failed to render and was removed`,
			error
		);
	}

	render() {
		return this.state.failed ? null : this.props.children;
	}
}
