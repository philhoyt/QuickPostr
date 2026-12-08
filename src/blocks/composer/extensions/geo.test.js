/**
 * Unit tests for the geo extension's value handling.
 *
 * These used to be buildQuickpostrFields() tests. The property that matters
 * is unchanged: the geo key is omitted *entirely* when there is nothing to
 * save, and null coordinates are never sent.
 */
import { collectExtensionFields } from './collect.js';

// GeoChip pulls in @wordpress/element, whose react-dom peer is a WordPress
// global on the front end and not installed here. The chip's rendering is not
// under test; the value handling around it is.
jest.mock( '../components/GeoChip.jsx', () => () => null );

describe( 'geo extension', () => {
	let geo;
	let registry;

	beforeEach( () => {
		window.quickpostrConfig = { geoTagrActive: true };
		jest.resetModules();
		registry = require( '../../../extensions/registry.js' );
		geo = require( './geo.js' );
	} );

	afterEach( () => {
		registry.resetExtensions();
		delete window.quickpostr;
	} );

	const activeGeo = {
		active: true,
		lat: 51.5072,
		lng: -0.1276,
		place: 'London',
		address: 'Westminster, London',
	};

	/**
	 * Run the real collection path with only the geo extension registered.
	 *
	 * @param {Object} value The geo value.
	 * @return {Object} The request fields.
	 */
	function fields( value ) {
		expect( geo.registerGeoExtension( window.quickpostr ) ).toBe( true );
		return collectExtensionFields(
			registry.getExtensions(),
			{ geo: value },
			'status'
		);
	}

	it( 'does not register when GeoTagr is inactive', () => {
		window.quickpostrConfig = { geoTagrActive: false };
		expect( geo.registerGeoExtension( window.quickpostr ) ).toBe( false );
		expect( registry.getExtensions() ).toEqual( [] );
	} );

	it( 'does not register when GeoTagr registers the extension itself', () => {
		window.quickpostrConfig = {
			geoTagrActive: true,
			geoTagrRegistersExtension: true,
		};
		expect( geo.registerGeoExtension( window.quickpostr ) ).toBe( false );
		expect( registry.getExtensions() ).toEqual( [] );
	} );

	it( 'registers as a persistent chip at priority 25', () => {
		geo.registerGeoExtension( window.quickpostr );
		const [ ext ] = registry.getExtensions();
		expect( ext.name ).toBe( 'geo' );
		expect( ext.priority ).toBe( 25 );
		expect( ext.persist ).toBe( true );
		expect( typeof ext.chip ).toBe( 'function' );
		expect( ext.initialValue() ).toEqual( geo.EMPTY_GEO );
	} );

	it( 'maps active geo state onto quickpostr_ext.geo', () => {
		expect( fields( activeGeo ) ).toEqual( {
			quickpostr_ext: {
				geo: {
					lat: 51.5072,
					lng: -0.1276,
					place: 'London',
					address: 'Westminster, London',
				},
			},
		} );
	} );

	it( 'sends nothing when the chip was dismissed', () => {
		expect( fields( { ...activeGeo, active: false } ) ).toEqual( {} );
	} );

	it( 'sends nothing when geolocation failed and left a null lat', () => {
		expect( fields( { ...geo.EMPTY_GEO, active: true } ) ).toEqual( {} );
	} );

	it( 'sends a typed place name even with no coordinates', () => {
		const result = fields( {
			active: true,
			lat: null,
			lng: null,
			place: 'My Back Garden',
			address: '',
		} );
		expect( result.quickpostr_ext.geo ).toEqual( {
			place: 'My Back Garden',
		} );
	} );

	it( 'omits lat/lng entirely rather than sending null', () => {
		const result = fields( {
			active: true,
			lat: null,
			lng: null,
			place: 'Somewhere',
			address: 'Some road',
		} );
		expect( 'lat' in result.quickpostr_ext.geo ).toBe( false );
		expect( 'lng' in result.quickpostr_ext.geo ).toBe( false );
		expect( result.quickpostr_ext.geo.address ).toBe( 'Some road' );
	} );

	it( 'treats a whitespace-only place name as empty', () => {
		expect(
			fields( {
				active: true,
				lat: null,
				lng: null,
				place: '   ',
				address: '',
			} )
		).toEqual( {} );
	} );

	it( 'accepts a zero latitude rather than treating it as missing', () => {
		const result = fields( {
			active: true,
			lat: 0,
			lng: 0,
			place: 'Null Island',
			address: '',
		} );
		expect( result.quickpostr_ext.geo.lat ).toBe( 0 );
		expect( result.quickpostr_ext.geo.lng ).toBe( 0 );
	} );
} );
