/**
 * The fetched Open Graph preview shown under the link composer's URL field.
 *
 * @param {Object}                                                                  props
 * @param {{image?: string, domain?: string, title?: string, description?: string}} props.preview
 */
export default function LinkPreviewCard( { preview } ) {
	return (
		<div className="qp-link-composer__preview">
			{ preview.image && (
				<div className="qp-link-composer__preview-image">
					<img src={ preview.image } alt="" loading="lazy" />
				</div>
			) }
			<div className="qp-link-composer__preview-body">
				{ preview.domain && (
					<span className="qp-link-composer__preview-domain">
						{ preview.domain }
					</span>
				) }
				{ preview.title && (
					<strong className="qp-link-composer__preview-title">
						{ preview.title }
					</strong>
				) }
				{ preview.description && (
					<p className="qp-link-composer__preview-description">
						{ preview.description }
					</p>
				) }
			</div>
		</div>
	);
}
