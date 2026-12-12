/**
 * Unit tests for uploadVideo()'s three media paths.
 */
import {
	uploadMedia,
	requestVideoMuxrUpload,
	uploadToMux,
	pollVideoMuxrStatus,
} from './api.js';
import { buildMuxVideoContent, buildVideoContent } from './videoContent.js';
import { uploadVideo } from './videoUpload.js';

jest.mock( './api.js', () => ( {
	...jest.requireActual( './api.js' ),
	uploadMedia: jest.fn(),
	requestVideoMuxrUpload: jest.fn(),
	uploadToMux: jest.fn(),
	pollVideoMuxrStatus: jest.fn(),
} ) );

describe( 'uploadVideo', () => {
	const file = { name: 'clip.mp4', type: 'video/mp4' };

	beforeEach( () => {
		jest.clearAllMocks();
	} );

	it( 'uploads a fresh file to Mux and reports each phase', async () => {
		requestVideoMuxrUpload.mockResolvedValue( {
			upload_id: 'up_1',
			upload_url: 'https://mux/up',
		} );
		uploadToMux.mockResolvedValue();
		pollVideoMuxrStatus.mockResolvedValue( {
			playbackId: 'pb',
			assetId: 'as',
			aspectRatio: '16:9',
		} );
		const events = [];
		const onPhase = jest.fn( ( p ) => events.push( p ) );
		const onProgress = jest.fn( ( p ) => events.push( p ) );

		const fields = await uploadVideo(
			{ file, libraryMediaItem: null, caption: 'Hi', useMux: true },
			{ onPhase, onProgress }
		);

		expect( fields ).toEqual( {
			content: buildMuxVideoContent( 'pb', 'as', '16:9', 'Hi' ),
			quickpostr_video: { playback_id: 'pb', asset_id: 'as' },
		} );
		expect( uploadToMux ).toHaveBeenCalledWith(
			'https://mux/up',
			file,
			onProgress
		);
		expect( pollVideoMuxrStatus ).toHaveBeenCalledWith( 'up_1' );
		expect( events ).toEqual( [ 'uploading', 0, 'processing' ] );
		expect( uploadMedia ).not.toHaveBeenCalled();
	} );

	it( 'uses a media-library pick without uploading', async () => {
		const fields = await uploadVideo( {
			file: null,
			libraryMediaItem: { id: 12, source_url: 'https://x/v.mp4' },
			caption: '',
			useMux: false,
		} );

		expect( fields ).toEqual( {
			content: buildVideoContent( 12, 'https://x/v.mp4', '' ),
			featured_media: 12,
		} );
		expect( uploadMedia ).not.toHaveBeenCalled();
		expect( requestVideoMuxrUpload ).not.toHaveBeenCalled();
	} );

	it( 'uploads a fresh file to WordPress when Mux is not in use', async () => {
		uploadMedia.mockResolvedValue( {
			id: 34,
			source_url: 'https://x/clip.mp4',
		} );

		const fields = await uploadVideo( {
			file,
			libraryMediaItem: null,
			caption: 'Cap',
			useMux: false,
		} );

		expect( uploadMedia ).toHaveBeenCalledWith( file );
		expect( fields ).toEqual( {
			content: buildVideoContent( 34, 'https://x/clip.mp4', 'Cap' ),
			featured_media: 34,
		} );
	} );
} );
