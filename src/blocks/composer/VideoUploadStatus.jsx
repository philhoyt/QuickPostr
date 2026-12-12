/**
 * Upload progress and processing notices for a video going to Mux.
 */
import { useEffect, useId } from '@wordpress/element';
import { __, sprintf } from '@wordpress/i18n';
import { speak } from '@wordpress/a11y';

/** Upload progress is announced each time it crosses a multiple of this. */
const ANNOUNCE_STEP_PERCENT = 25;

/**
 * @param {Object}                          props
 * @param {'idle'|'uploading'|'processing'} props.phase    Where the Mux upload is.
 * @param {number}                          props.progress Upload percentage, 0–100.
 */
export default function VideoUploadStatus( { phase, progress } ) {
	const progressLabelId = useId();

	// The progressbar carries the exact value for anyone who asks; announcing
	// every percent would drown out everything else, so speak milestones only.
	const milestone =
		phase === 'uploading'
			? Math.floor( progress / ANNOUNCE_STEP_PERCENT ) *
				ANNOUNCE_STEP_PERCENT
			: null;

	useEffect( () => {
		if ( milestone !== null ) {
			speak(
				sprintf(
					/* translators: %d: upload progress percentage */
					__( 'Uploading… %d%%', 'quickpostr' ),
					milestone
				)
			);
		}
	}, [ milestone ] );

	useEffect( () => {
		if ( phase === 'processing' ) {
			speak(
				__( 'Processing video… this can take a minute.', 'quickpostr' )
			);
		}
	}, [ phase ] );

	if ( phase === 'uploading' ) {
		return (
			<div className="qp-video-progress">
				<div
					className="qp-video-progress__bar"
					role="progressbar"
					aria-labelledby={ progressLabelId }
					aria-valuenow={ progress }
					aria-valuemin={ 0 }
					aria-valuemax={ 100 }
				>
					<span
						className="qp-video-progress__fill"
						style={ { width: `${ progress }%` } }
					/>
				</div>
				<span
					className="qp-video-progress__label"
					id={ progressLabelId }
				>
					{ sprintf(
						/* translators: %d: upload progress percentage */
						__( 'Uploading… %d%%', 'quickpostr' ),
						progress
					) }
				</span>
			</div>
		);
	}

	if ( phase === 'processing' ) {
		return (
			<div className="qp-video-processing">
				<span
					className="qp-video-processing__spinner"
					aria-hidden="true"
				/>
				<span>
					{ __(
						'Processing video… this can take a minute.',
						'quickpostr'
					) }
				</span>
			</div>
		);
	}

	return null;
}
