/**
 * Unit tests for the VideoMuxr REST helpers in api.js.
 *
 * api.js binds `window.quickpostrConfig` at module load, so the module is
 * re-required after the config is set up in each test.
 */
describe( 'VideoMuxr api helpers', () => {
	let api;

	beforeEach( () => {
		window.quickpostrConfig = {
			restUrl: 'https://example.com/wp-json/',
			nonce: 'test-nonce',
		};
		jest.resetModules();
		api = require( './api.js' );
		global.fetch = jest.fn();
	} );

	afterEach( () => {
		jest.useRealTimers();
		delete global.fetch;
	} );

	function mockJsonOnce( body, ok = true, status = 200 ) {
		global.fetch.mockResolvedValueOnce( {
			ok,
			status,
			json: async () => body,
		} );
	}

	describe( 'requestVideoMuxrUpload', () => {
		it( 'POSTs to the direct-upload route with the REST nonce', async () => {
			mockJsonOnce( { upload_id: 'up_1', upload_url: 'https://mux/up' } );

			const result = await api.requestVideoMuxrUpload();

			expect( result ).toEqual( {
				upload_id: 'up_1',
				upload_url: 'https://mux/up',
			} );
			const [ url, init ] = global.fetch.mock.calls[ 0 ];
			expect( url ).toBe(
				'https://example.com/wp-json/videomuxr/v1/direct-upload'
			);
			expect( init.method ).toBe( 'POST' );
			expect( init.headers[ 'X-WP-Nonce' ] ).toBe( 'test-nonce' );
		} );

		it( 'throws the server message on a non-ok response', async () => {
			mockJsonOnce( { message: 'Mux not configured' }, false, 500 );
			await expect( api.requestVideoMuxrUpload() ).rejects.toThrow(
				'Mux not configured'
			);
		} );

		it( 'falls back to a translatable status message without a body', async () => {
			global.fetch.mockResolvedValueOnce( {
				ok: false,
				status: 502,
				json: async () => {
					throw new SyntaxError( 'not json' );
				},
			} );
			await expect( api.requestVideoMuxrUpload() ).rejects.toThrow(
				'Request failed (HTTP 502).'
			);
		} );
	} );

	describe( 'pollVideoMuxrStatus', () => {
		it( 'resolves with playback details when the asset is ready', async () => {
			mockJsonOnce( {
				status: 'ready',
				playback_id: 'pb_123',
				asset_id: 'as_456',
				aspect_ratio: '16:9',
			} );

			await expect( api.pollVideoMuxrStatus( 'up_1' ) ).resolves.toEqual(
				{
					playbackId: 'pb_123',
					assetId: 'as_456',
					aspectRatio: '16:9',
				}
			);
		} );

		it( 'rejects when Mux reports an errored asset', async () => {
			mockJsonOnce( { status: 'errored' } );
			await expect( api.pollVideoMuxrStatus( 'up_1' ) ).rejects.toThrow(
				/could not process/i
			);
		} );

		it( 'keeps polling while the status is not ready, then resolves', async () => {
			jest.useFakeTimers();
			mockJsonOnce( { status: 'waiting' } );
			mockJsonOnce( {
				status: 'ready',
				playback_id: 'pb_777',
				asset_id: 'as_888',
				aspect_ratio: '9:16',
			} );

			const promise = api.pollVideoMuxrStatus( 'up_1' );

			// First poll runs immediately and schedules the next via setTimeout.
			await Promise.resolve();
			await jest.advanceTimersByTimeAsync( 3000 );

			await expect( promise ).resolves.toEqual( {
				playbackId: 'pb_777',
				assetId: 'as_888',
				aspectRatio: '9:16',
			} );
			expect( global.fetch ).toHaveBeenCalledTimes( 2 );
		} );
	} );
} );

describe( 'uploadMedia', () => {
	let api;

	beforeEach( () => {
		window.quickpostrConfig = {
			restUrl: 'https://example.com/wp-json/',
			nonce: 'test-nonce',
		};
		jest.resetModules();
		api = require( './api.js' );
		global.fetch = jest.fn();
	} );

	afterEach( () => {
		delete global.fetch;
	} );

	const file = { name: 'my photo.jpg', type: 'image/jpeg' };

	it( 'POSTs the raw file to the media route', async () => {
		global.fetch.mockResolvedValueOnce( {
			ok: true,
			status: 201,
			json: async () => ( { id: 7, source_url: 'https://x/a.jpg' } ),
		} );

		await expect( api.uploadMedia( file ) ).resolves.toEqual( {
			id: 7,
			source_url: 'https://x/a.jpg',
		} );
		const [ url, init ] = global.fetch.mock.calls[ 0 ];
		expect( url ).toBe( 'https://example.com/wp-json/wp/v2/media' );
		expect( init.method ).toBe( 'POST' );
		expect( init.body ).toBe( file );
		expect( init.headers ).toEqual( {
			'X-WP-Nonce': 'test-nonce',
			'Content-Disposition': 'attachment; filename="my%20photo.jpg"',
			'Content-Type': 'image/jpeg',
		} );
		expect( global.fetch ).toHaveBeenCalledTimes( 1 );
	} );

	it( 'writes the alt text in a follow-up request', async () => {
		global.fetch
			.mockResolvedValueOnce( {
				ok: true,
				status: 201,
				json: async () => ( { id: 7, alt_text: '' } ),
			} )
			.mockResolvedValueOnce( {
				ok: true,
				status: 200,
				json: async () => ( { id: 7, alt_text: 'A dog' } ),
			} );

		await expect( api.uploadMedia( file, '  A dog ' ) ).resolves.toEqual( {
			id: 7,
			alt_text: 'A dog',
		} );
		const [ url, init ] = global.fetch.mock.calls[ 1 ];
		expect( url ).toBe( 'https://example.com/wp-json/wp/v2/media/7' );
		expect( JSON.parse( init.body ) ).toEqual( { alt_text: 'A dog' } );
	} );

	it( 'throws the server message on a failed upload', async () => {
		global.fetch.mockResolvedValueOnce( {
			ok: false,
			status: 413,
			json: async () => ( { message: 'File is too big' } ),
		} );
		await expect( api.uploadMedia( file ) ).rejects.toThrow(
			'File is too big'
		);
	} );

	it( 'falls back to the status message without a JSON body', async () => {
		global.fetch.mockResolvedValueOnce( {
			ok: false,
			status: 500,
			json: async () => {
				throw new SyntaxError( 'not json' );
			},
		} );
		await expect( api.uploadMedia( file ) ).rejects.toThrow(
			'Request failed (HTTP 500).'
		);
	} );
} );
