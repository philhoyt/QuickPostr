# Extending the composer

Since 0.21.0 another plugin can add a control to the QuickPostr composer without touching QuickPostr's code. The companion registers an extension once in PHP and once in JS. It then gets a chip in the meta bar or a row above the body (or both), a slot in the submitted post data, and a server callback that saves its value. Location is built on this API: GeoTagr 0.11.0 and later register their own Location chip through it, so anything the location chip can do, your extension can do too.

This document is the contract. The fixture companion under `tests/fixtures/quickpostr-test-extension/` is a complete, minimal example of both halves.

## When to use it, and when not to

Use an extension when the user needs to set something while writing the post: a mood, a rating, a weather note, a suggested tag they can accept. The value travels with the post and your callback saves it.

Do not use an extension for behaviour that needs no input from the user. A plugin that stores the weather for a post, for example, should hook the event that already records the location (GeoTagr fires `geo_tagr_meta_saved`) and look the weather up. That works for composer posts, editor posts and imports alike and does not depend on QuickPostr. Use `quickpostr_post_saved` only when the behaviour is about composer posts specifically.

## The PHP half

```php
add_action( 'quickpostr_register_extensions', function () {
	quickpostr_register_extension(
		'mood',
		array(
			'script'        => 'mood-quickpostr',   // A registered script handle. Required.
			'style'         => 'mood-quickpostr',   // A registered style handle. Optional.
			'schema'        => array(               // JSON Schema for the value. Required, must set 'type'.
				'type'  => 'array',
				'items' => array( 'type' => 'integer' ),
			),
			'save_callback' => function ( $value, WP_Post $post ) {   // Required.
				$taxonomy = get_taxonomy( 'mood' );
				if ( ! current_user_can( $taxonomy->cap->assign_terms ) ) {
					return new WP_Error( 'mood_forbidden', 'Cannot assign moods.' );
				}
				wp_set_object_terms( $post->ID, array_map( 'absint', $value ), 'mood' );
			},
			'config'        => function () {        // Optional. Lands in quickpostrConfig.extensions.mood.
				return array( 'popular' => mood_popular_terms( 12 ) );
			},
			'standalone'    => false,               // Optional. See "Standalone extensions". Since 0.23.0.
			'label'         => __( 'Mood', 'mood' ), // Optional. Name shown under Settings > QuickPostr > Chip Order. Since 0.24.0.
		)
	);
} );
```

### Registration

- `quickpostr_register_extensions` fires on `init` at priority 20, after post types and taxonomies exist. Registering outside the action also works as long as it happens before `rest_api_init` or before the block renders.
- The name must match `[a-z0-9-]+` and must be the same in PHP and JS. `title` and `date` are reserved. `geo` is taken when GeoTagr is active: by GeoTagr itself from 0.11.0, and by QuickPostr's built-in fallback chip with an older GeoTagr.
- `quickpostr_register_extension()` returns `false` and raises a `_doing_it_wrong()` notice for a duplicate name, a bad name, a missing `script`, a `schema` without `type`, a `save_callback` or `config` that is not callable, or a `standalone` that is not a boolean. Nothing is registered in that case.
- `quickpostr_get_extensions()` returns every registered extension keyed by name.
- Register the script with `wp_register_script()` on `init`; QuickPostr enqueues it, and the style, when the composer renders. A handle that was never registered is skipped and logged under `WP_DEBUG`, and the PHP half keeps working without the chip.
- A companion that only makes sense inside the composer can declare `Requires Plugins: quickpostr` in its plugin header (WordPress 6.5 and later). One that also works on its own checks `function_exists( 'quickpostr_register_extension' )`.

### The schema

The value is validated by WordPress core as part of the `/wp/v2/posts` request arguments, using the schema you give. A value that fails, or a key no extension registered, is rejected with `rest_invalid_param` before any post is inserted. Use the subset of JSON Schema that `rest_validate_value_from_schema()` understands: `type`, `properties`, `additionalProperties`, `items`, `enum`, `minimum`, `maximum`, `minLength`, `maxLength`, `pattern`, `format`, `required`. An `array` needs `items`. QuickPostr checks only that `type` is set; test your schema with a real request.

### The save callback

`save_callback( mixed $value, WP_Post $post )` runs after `wp_insert_post()` has committed the post. That has consequences:

- It cannot fail the request. Returning a `WP_Error` or throwing does not undo the post; it logs the problem under `WP_DEBUG`, lets the other extensions run, and keeps your value out of the `$saved` array that `quickpostr_post_saved` reports. Treat the callback as best effort.
- QuickPostr checks `current_user_can( 'edit_post', $post->ID )` before calling any callback. That is the gate for writing to the post, not for what your callback does. A callback that assigns terms checks the taxonomy's `assign_terms` capability; one that writes another plugin's meta follows that plugin's rules; every callback checks that referenced IDs exist.
- Core has validated and type-coerced the value, but nested values arrive as sent. Sanitize what you store.
- The field is a public write surface. Any REST client that can edit the post can send `quickpostr_ext`, exactly as it can send `tags` or `meta`. The composer is the intended client, not the only one. The field is write-only: nothing is read back through it.

### `quickpostr_post_saved`

```php
add_action( 'quickpostr_post_saved', function ( WP_Post $post, array $saved, WP_REST_Request $request, bool $creating ) {
	if ( 'publish' !== $post->post_status || empty( $saved['mood'] ) ) {
		return;
	}
	// ...
}, 10, 4 );
```

Fires after a post flagged as a composer post (`_quickpostr_post` meta) is created or updated through REST, after QuickPostr has set its title and source terms. `$saved` holds the values whose `save_callback` completed without an error, keyed by extension name; it is empty when the request carried none. `$creating` is true on insert and false on update.

The flag marks the post, not the request, so this also fires for the status composer's draft autosave (a draft with no extension values) and for later editor saves that go through REST. Check `$post->post_status` and `$saved` as the example does.

### `quickpostr_generated_title`

```php
add_filter( 'quickpostr_generated_title', function ( string $title, WP_Post $post, WP_REST_Request $request, string $format_term ) {
	$film = get_post_meta( $post->ID, 'my_film_title', true );
	return $film ? 'Watched ' . $film : $title;
}, 10, 4 );
```

Since 0.23.0. Filters the title QuickPostr generates for a composer post: the opening words of the text, or "Status — {date}" when there is no text. `$format_term` is `status`, `photo`, `video` or `link`.

- It is never applied to a title the author typed in the title chip.
- Save callbacks have already run when it fires, on create and on update, so build the title from what your callback stored. Do not call an outside service here.
- Tags are stripped from the result. An empty or non-string result falls back to the generated title.
- A filtered title is still a generated one: it is hidden on the front end the same way, and shown in the admin, in feeds and to ActivityPub.

### Standalone extensions

Since 0.23.0. A status needs text before it can be posted, and WordPress refuses a post whose title, content and excerpt are all empty. An extension whose value is a post in its own right, such as a film logged with no comment, declares `standalone` in both halves:

```php
quickpostr_register_extension( 'watched', array( /* … */ 'standalone' => true ) );
```

```js
window.quickpostr.registerExtension( 'watched', { /* … */ standalone: true } );
```

- In status mode the Post button is enabled when the body has text or a standalone extension has a value that will be sent: active in the mode, not `isEmpty`, and `serialize` returned something.
- On the server, a request whose `quickpostr_ext` carries a standalone extension's key may create or update a post with no title, content or excerpt. The key being present is what counts. Your `save_callback` runs after the post exists, so a value you then reject (an ID you cannot find) still leaves an empty post behind, titled "Status — {date}" unless a `quickpostr_generated_title` filter says otherwise.
- Photo, video and link posts never needed text, so the flag changes nothing there.
- Any REST client that can create posts can use this, the same as the rest of the field.
- On QuickPostr before 0.23.0 both flags are ignored and text stays required. Check `window.quickpostr.apiVersion >= 2` if your UI needs to know.

## The JS half

```js
import { __ } from '@wordpress/i18n';
import { MoodChip } from './MoodChip';

window.quickpostr.registerExtension( 'mood', {
	label: __( 'Mood', 'mood' ),
	priority: 30,                        // Built-ins: title 10, date 20, geo 25. Default 50. A saved Chip Order wins.
	modes: [ 'status', 'photo', 'video', 'link' ],   // Default: all four.
	initialValue: () => [],              // Default: () => null.
	isEmpty: ( value ) => value.length === 0,        // Default: null, undefined or ''.
	serialize: ( value ) => value.map( ( term ) => term.id ),   // Default: the value as is.
	persist: false,                      // true keeps the value after posting. Default false.
	standalone: false,                   // true lets a status post with no text. Default false. Since 0.23.0.
	chip: MoodChip,                      // Rendered in the meta bar.
	tray: null,                          // Rendered as a full-width row above the body.
} );
```

### Loading

- Your script lists `quickpostr-extensions` as a dependency. That handle is QuickPostr's registry script; the composer depends on it too, so `window.quickpostr` exists before either of you runs.
- Order between your script and the composer does not matter. The composer subscribes to the registry, so a chip registered after the composer mounted appears on the next render.
- Build with `@wordpress/scripts`. React then comes from `wp-element`, the same copy the composer uses, which is what lets your components use hooks inside the composer tree. A companion that bundles its own React breaks hooks.
- `registerExtension()` returns `false` and warns in the console for a duplicate name, a bad name, or a definition with neither `chip` nor `tray`. It never throws.
- `window.quickpostr` also exposes `apiVersion`, `getExtensions()` (the sorted list) and `subscribe( listener )`. `apiVersion` is 2 since 0.23.0 (the `standalone` flag) and was 1 before. Versions only add, so test `apiVersion >= n`, never equality.

### What a chip or tray receives

```js
function MoodChip( { value, setValue, isOpen, onToggle, context, config } ) {}
function MoodTray( { value, setValue, context, config } ) {}
```

| Prop | What it is |
|---|---|
| `value`, `setValue` | Your extension's state. The composer owns it, so it survives a mode switch, and a chip and tray of the same extension share it. |
| `isOpen`, `onToggle` | Chip only. The composer lets one chip panel be open at a time, built-in or extension. Render your panel when `isOpen` is true and call `onToggle()` from your toggle button. |
| `config` | What your PHP `config` callback returned, or `{}`. |
| `context.mode` | `status`, `photo`, `video` or `link`. |
| `context.text` | The current plain text of the body: the status text, the photo or video caption, or the link URL. Updated as the user types, not debounced. |
| `context.geo` | The location chip's value when GeoTagr is active: `{ lat, lng, place, address, active }`. `null` otherwise. |
| `context.date` | The date chip's value: `''` for "now", otherwise a `datetime-local` string. |
| `context.busy` | True while a post is being submitted. Disable your controls. |

Use the `qp-chip`, `qp-chip__header`, `qp-chip__toggle`, `qp-chip__label` and `qp-chip__panel` classes and your chip looks like the built-in ones. Add `qp-chip--open` to the root while open and `qp-chip__toggle--set` to the button while a value is set.

### What happens on submit

1. For every extension active in the current mode, the composer reads your value, skips it if `isEmpty( value )` is true, and otherwise stores `serialize( value )` under your name.
2. The result is sent as `quickpostr_ext: { mood: [ 12, 40 ] }` next to `tags`, `categories` and the rest. When nothing is set, the key is absent.
3. Core validates it against the composed schema. Your `save_callback` runs with the value and the post. `quickpostr_post_saved` fires.
4. After a successful post, every value with `persist: false` is reset to `initialValue()`.

### Failure isolation

- Your chip and tray render inside an error boundary. A render error removes your component and logs it; the composer keeps working.
- `initialValue`, `isEmpty` and `serialize` are called through a guard. A throw is logged; `initialValue` falls back to `null`, `isEmpty` to `true`, and a throwing `serialize` leaves your value out of the request rather than blocking the post.
- Event handlers and async work in your components are yours to guard. Nothing the composer does will catch them.

## What this API does not do yet

- Give extensions the tag and category selections or a way to add terms. The term pickers still live inside each composer mode. This arrives with the first companion that needs it.
- Keep extension values across a reload. A status draft autosaves its text, not its extension values.
- Let an extension add a fifth composer mode.
- Show extension values for editing on existing posts. The WordPress editor handles edits.
