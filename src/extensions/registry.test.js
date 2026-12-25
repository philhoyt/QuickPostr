/**
 * Unit tests for the companion extension registry.
 *
 * The registry is a plain store the composer reads through
 * useSyncExternalStore, so the properties that matter are: rejected
 * registrations never throw, the list is sorted, subscribers hear about
 * changes, and the snapshot is the same array until something changes.
 */
describe( 'extension registry', () => {
	let registry;
	let warn;

	beforeEach( () => {
		jest.resetModules();
		warn = jest.spyOn( console, 'warn' ).mockImplementation( () => {} );
		registry = require( './registry.js' );
	} );

	afterEach( () => {
		registry.resetExtensions();
		warn.mockRestore();
		delete window.quickpostr;
	} );

	const Chip = () => null;

	it( 'exposes the public API on window.quickpostr', () => {
		expect( window.quickpostr.apiVersion ).toBe( 2 );
		expect( typeof window.quickpostr.registerExtension ).toBe( 'function' );
		expect( typeof window.quickpostr.getExtensions ).toBe( 'function' );
		expect( typeof window.quickpostr.subscribe ).toBe( 'function' );
		expect( window.quickpostr.resetExtensions ).toBeUndefined();
	} );

	it( 'registers a chip with defaults filled in', () => {
		expect( registry.registerExtension( 'mood', { chip: Chip } ) ).toBe(
			true
		);
		const [ ext ] = registry.getExtensions();
		expect( ext.name ).toBe( 'mood' );
		expect( ext.label ).toBe( 'mood' );
		expect( ext.priority ).toBe( 50 );
		expect( ext.modes ).toEqual( [ 'status', 'photo', 'video', 'link' ] );
		expect( ext.initialValue() ).toBeNull();
		expect( ext.isEmpty( null ) ).toBe( true );
		expect( ext.isEmpty( '' ) ).toBe( true );
		expect( ext.isEmpty( 0 ) ).toBe( false );
		expect( ext.serialize( 'x' ) ).toBe( 'x' );
		expect( ext.persist ).toBe( false );
		expect( ext.standalone ).toBe( false );
		expect( ext.chip ).toBe( Chip );
		expect( ext.tray ).toBeNull();
	} );

	it( 'keeps standalone only when it is exactly true', () => {
		registry.registerExtension( 'watched', {
			chip: Chip,
			standalone: true,
		} );
		registry.registerExtension( 'mood', { chip: Chip, standalone: 'yes' } );
		const byName = Object.fromEntries(
			registry.getExtensions().map( ( e ) => [ e.name, e.standalone ] )
		);
		expect( byName ).toEqual( { watched: true, mood: false } );
	} );

	it( 'accepts a tray-only extension', () => {
		expect( registry.registerExtension( 'hint', { tray: Chip } ) ).toBe(
			true
		);
		expect( registry.getExtensions()[ 0 ].tray ).toBe( Chip );
	} );

	it( 'rejects an extension with neither chip nor tray', () => {
		expect( registry.registerExtension( 'ghost', { label: 'x' } ) ).toBe(
			false
		);
		expect( registry.getExtensions() ).toEqual( [] );
		expect( warn ).toHaveBeenCalledTimes( 1 );
	} );

	it( 'rejects a duplicate name and keeps the first', () => {
		const Other = () => null;
		registry.registerExtension( 'mood', { chip: Chip } );
		expect( registry.registerExtension( 'mood', { chip: Other } ) ).toBe(
			false
		);
		expect( registry.getExtensions() ).toHaveLength( 1 );
		expect( registry.getExtensions()[ 0 ].chip ).toBe( Chip );
	} );

	it( 'rejects a name outside [a-z0-9-]+', () => {
		expect( registry.registerExtension( 'Mood', { chip: Chip } ) ).toBe(
			false
		);
		expect( registry.registerExtension( 'ext:geo', { chip: Chip } ) ).toBe(
			false
		);
		expect( registry.registerExtension( 42, { chip: Chip } ) ).toBe(
			false
		);
	} );

	it( 'drops unknown modes and keeps the known ones', () => {
		registry.registerExtension( 'x', {
			chip: Chip,
			modes: [ 'photo', 'audio' ],
		} );
		expect( registry.getExtensions()[ 0 ].modes ).toEqual( [ 'photo' ] );
	} );

	it( 'sorts by priority, then registration order', () => {
		registry.registerExtension( 'c', { chip: Chip, priority: 30 } );
		registry.registerExtension( 'a', { chip: Chip, priority: 10 } );
		registry.registerExtension( 'b', { chip: Chip, priority: 30 } );
		registry.registerExtension( 'd', { chip: Chip } );
		expect( registry.getExtensions().map( ( e ) => e.name ) ).toEqual( [
			'a',
			'c',
			'b',
			'd',
		] );
	} );

	it( 'notifies subscribers and stops after unsubscribe', () => {
		const listener = jest.fn();
		const unsubscribe = registry.subscribe( listener );

		registry.registerExtension( 'a', { chip: Chip } );
		expect( listener ).toHaveBeenCalledTimes( 1 );

		registry.registerExtension( 'a', { chip: Chip } );
		expect( listener ).toHaveBeenCalledTimes( 1 );

		unsubscribe();
		registry.registerExtension( 'b', { chip: Chip } );
		expect( listener ).toHaveBeenCalledTimes( 1 );
	} );

	it( 'returns the same snapshot until the list changes', () => {
		registry.registerExtension( 'a', { chip: Chip } );
		const first = registry.getExtensions();
		expect( registry.getExtensions() ).toBe( first );

		registry.registerExtension( 'a', { chip: Chip } );
		expect( registry.getExtensions() ).toBe( first );

		registry.registerExtension( 'b', { chip: Chip } );
		expect( registry.getExtensions() ).not.toBe( first );
	} );
} );
