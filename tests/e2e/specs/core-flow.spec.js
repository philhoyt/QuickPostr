/**
 * The plugin's main flow, start to finish, the way a site owner meets it:
 * place the Composer block on a page in the editor, publish a post with it
 * from the front end, then see that post on the site as a visitor.
 *
 * The other specs create their pages over REST. This one goes through the
 * block editor on purpose, so a block that fails to register, insert or save
 * fails here.
 */
const {
	test,
	expect,
	FEED_BLOCKS,
	forceDeleteMatching,
	deleteE2eDrafts,
} = require( '../fixtures' );

test.describe( 'Core flow', () => {
	test( 'places the composer in the editor, posts from the front end, and shows the post to visitors', async ( {
		page,
		admin,
		editor,
		requestUtils,
		browser,
		baseURL,
	} ) => {
		// Every record this spec creates carries the stamp, so the cleanup
		// can find them by it even when the spec fails before it has an ID.
		const stamp = String( Date.now() );
		const text = `E2E core flow ${ stamp }`;
		const composerTitle = `E2E core flow composer ${ stamp }`;
		let postId = null;
		let visitor = null;

		try {
			// A draft left by a failed spec would bring up the resume banner.
			await deleteE2eDrafts( requestUtils );

			// 1. Place the block through the inserter and publish the page.
			await admin.createNewPost( {
				postType: 'page',
				title: composerTitle,
			} );

			await page
				.getByRole( 'toolbar', { name: 'Document tools' } )
				.getByRole( 'button', { name: /block inserter/i } )
				.click();
			await page
				.getByRole( 'region', { name: 'Block Library' } )
				.getByRole( 'searchbox' )
				.fill( 'QuickPostr Composer' );
			await page
				.getByRole( 'option', { name: 'QuickPostr Composer' } )
				.click();

			// The editor shows the static preview, not a crashed or
			// unsupported block.
			await expect(
				editor.canvas.locator( '.quickpostr-composer-preview' )
			).toBeVisible();
			await expect(
				editor.canvas.locator( '.block-editor-warning' )
			).toHaveCount( 0 );

			const composerPageId = await editor.publishPost();
			expect( composerPageId ).toBeTruthy();

			// What was saved is the block and nothing else.
			const savedPage = await requestUtils.rest( {
				path: `/wp/v2/pages/${ composerPageId }`,
				params: { context: 'edit' },
			} );
			expect( savedPage.content.raw.trim() ).toBe(
				'<!-- wp:quickpostr/composer /-->'
			);

			// 2. Publish a post from the front end of that page.
			await page.goto( savedPage.link );

			const root = page.locator( '.quickpostr-composer-root' );
			await expect( root ).toBeVisible();

			await root.locator( '.qp-rich-editor__content' ).click();
			await page.keyboard.type( text );

			// exact: the title and date chips are also named "…post…".
			const submit = root.getByRole( 'button', {
				name: 'Post',
				exact: true,
			} );
			await expect( submit ).toBeEnabled();
			await submit.click();

			await expect
				.poll(
					async () => {
						const posts = await requestUtils.rest( {
							path: '/wp/v2/posts',
							params: {
								search: text,
								per_page: 1,
								context: 'edit',
							},
						} );
						if ( posts.length ) {
							postId = posts[ 0 ].id;
						}
						return posts.length;
					},
					{ timeout: 20_000 }
				)
				.toBe( 1 );

			const post = await requestUtils.rest( {
				path: `/wp/v2/posts/${ postId }`,
			} );
			expect( post.status ).toBe( 'publish' );

			// 3. A logged-out visitor sees it, on its own URL and in a feed.
			const feedPage = await requestUtils.createPage( {
				title: `E2E core flow feed ${ stamp }`,
				content: FEED_BLOCKS,
				status: 'publish',
			} );
			visitor = await browser.newContext( {
				baseURL,
				storageState: { cookies: [], origins: [] },
			} );
			const visitorPage = await visitor.newPage();

			const single = await visitorPage.goto( post.link );
			expect( single.status() ).toBe( 200 );
			await expect(
				visitorPage.getByText( text, { exact: true } ).first()
			).toBeVisible();

			await visitorPage.goto( feedPage.link );
			await expect(
				visitorPage
					.locator( '.wp-block-post-content' )
					.getByText( text, { exact: true } )
			).toBeVisible();

			// The composer itself stays hidden from visitors. The status and
			// title prove the page rendered, so the missing root is not just
			// a 404 or an error page.
			const composerVisit = await visitorPage.goto( savedPage.link );
			expect( composerVisit.status() ).toBe( 200 );
			await expect( visitorPage ).toHaveTitle(
				new RegExp( composerTitle )
			);
			await expect(
				visitorPage.locator( '.quickpostr-composer-root' )
			).toHaveCount( 0 );
		} finally {
			if ( visitor ) {
				await visitor.close();
			}
			await forceDeleteMatching( requestUtils, 'posts', stamp );
			await forceDeleteMatching( requestUtils, 'pages', stamp );
		}
	} );
} );
