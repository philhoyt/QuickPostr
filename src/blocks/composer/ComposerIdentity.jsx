/**
 * The signed-in user's avatar (or initials) and name at the top of the
 * composer.
 *
 * @param {Object}                                              props
 * @param {{name?: string, avatarUrls?: Object<string,string>}} props.user quickpostrConfig.currentUser.
 */
export default function ComposerIdentity( { user } ) {
	const avatarUrl = user.avatarUrls?.[ '48' ];
	const initials = ( user.name ?? '?' )
		.split( ' ' )
		.map( ( w ) => w[ 0 ] )
		.slice( 0, 2 )
		.join( '' )
		.toUpperCase();

	return (
		<div className="qp-composer__identity">
			<div className="qp-composer__avatar" aria-hidden="true">
				{ avatarUrl ? (
					<img src={ avatarUrl } alt="" width="32" height="32" />
				) : (
					<span>{ initials }</span>
				) }
			</div>
			<span className="qp-composer__user-name">{ user.name }</span>
		</div>
	);
}
