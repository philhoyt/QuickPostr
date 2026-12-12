/**
 * Upload progress and processing notices for a video going to Mux.
 */
import { useId } from '@wordpress/element';
import { __, sprintf } from '@wordpress/i18n';

/**
 * @param {Object}                          props
 * @param {'idle'|'uploading'|'processing'} props.phase    Where the Mux upload is.
 * @param {number}                          props.progress Upload percentage, 0–100.
 */
export default function VideoUploadStatus( { phase, progress } ) {
	const progressLabelId = useId();

	if ( phase === 'uploading' ) {
		return (
			<div className="qp-video-progress" role="status" aria-live="polite">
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
			<div
				className="qp-video-processing"
				role="status"
				aria-live="polite"
			>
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
