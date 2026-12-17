# Ratios

Ratios is a lightweight React Native collage editor for iOS and Android. It uses Expo and stores every project and reusable template as a versioned JSON document.

## Run locally

```powershell
yarn install
yarn android
```

Use `yarn ios` on macOS for the iOS simulator. Ratios uses a small native view recorder for high-resolution image and video output, so it requires a development/native build and does not run in Expo Go. After installing a development build, use `yarn start` to reconnect it to Metro.

For static TypeScript checks without building the app, use `yarn typecheck`.
Run the editor's geometry and document regression tests with `yarn test` on Node.js 24 or later.

## License

Ratios is available under the [PolyForm Noncommercial License 1.0.0](LICENSE).
You may copy, modify, and distribute it for permitted noncommercial purposes.
Commercial use requires prior written permission from the owners; see `LICENSE`
for the complete terms and required notice.

SVG/vector shapes use the Expo SDK 57-compatible `react-native-svg` version `15.15.4`.
An existing development build needs updated dependencies and a native rebuild to include this
module; reloading JavaScript alone does not add native SVG support.

GIF search uses the official [`@giphy/react-native-sdk`](https://github.com/Giphy/giphy-react-native-sdk)
`6.0.3` and its native grid for search, trending GIFs, animated previews, and pagination.
Its Expo config plugin is registered in `app.json`; dependencies must be installed and the
native development/release app rebuilt before use. Expo Go is not supported. Dependency
installation and lockfile regeneration must be done in an environment where restores are allowed.

Create separate **SDK** keys for Android and iOS in the [GIPHY developer dashboard](https://developers.giphy.com/dashboard/).
Set `EXPO_PUBLIC_GIPHY_ANDROID_SDK_KEY` and `EXPO_PUBLIC_GIPHY_IOS_SDK_KEY` in an ignored `.env`
file, or in the build environment. These replace the earlier `EXPO_PUBLIC_GIPHY_API_KEY`
REST configuration; use SDK keys, not REST API keys. `EXPO_PUBLIC_*` values are bundled with
the app and are not secrets. No shared/demo key is included. Reload during development;
release builds must be bundled with the appropriate platform key.

The SDK handles requests and preview caching, with G-rated GIF results and GIPHY attribution.
Clips and animated text are not enabled, and the unused SDK video cache is disabled.
Selected GIFs retain provider MP4 URLs and use the existing muted, looping collage video
renderer so transforms and export timing remain consistent. Ratios does not copy these assets
into project storage; preview and export require internet access.

## Editor capabilities

- Multiple image and video layers with multi-select import, free movement, resize, crop position,
  zoom, flip, rotation, fit, and frame ratio controls; selection outlines follow live transforms
- Newly added media keeps its original aspect ratio; replacing media in a template retains its
  chosen frame. Transform offers Fill width, Fill height, 2x width, and 2x height presets using
  100% or 200% of the page size while preserving frame proportions
- Crop offers portrait and landscape pairs (`3:4`/`4:3`, `4:5`/`5:4`, `9:16`/`16:9`,
  `2:3`/`3:2`), square, Original, and Free. Non-Free ratios stay locked during resizing
- Continuous sliders replace numeric steppers: scale `0.25x`-`5x`, crop zoom `1x`-`5x`,
  crop position and opacity `0`-`100%`, rotation `-180`-`180` degrees, and text size `8`-`144 px`.
  Double-tap a slider to restore the value it had when the control opened. Each drag or reset
  is one undo operation. X/Y scales are linked by default; locked crop ratios keep them linked.
  Selection handles and border thickness stay constant during scaling
- Optional snapping aligns layer edges and centers to the nearest page or visible-layer anchor,
  without page guides overriding closer media; grid and
  safe-area overlays remain visual guides and never block overlapping layers
- Snapped alignments show accent-colored guides and a badge. Rotation snaps within 3 degrees
  of 15-degree increments when snapping is enabled
- Style and Arrange both let you adjust opacity for media, text, and shapes.
  The media Style panel also controls corner radius, border color/opacity/thickness, solid/dashed/dotted
  or circular-dot patterns, dot spacing, inside/on-edge/outside placement, and shadow color,
  opacity, blur, and offsets. Styles are preserved in projects, templates, and exports
- Multi-page projects with shared coordinates: layers may cross page boundaries and are clipped
  into the correct portion of each exported image or video; selection follows cross-page drags
- Swipe horizontally to browse pages. Tap an unlocked layer to select it, then drag it to
  move it. Hold a page header to reorder pages.
- Page delete controls sit directly above the canvas and remain accessible when zoomed
- Text layers with style, alignment, color, and lightweight fade, rise, pulse, and typewriter animations
- Basic and elegant shapes, plus blossoms, daisies, lotus, leaves, clover, laurel wreaths,
  sparkles, flourishes, leafy dividers, silk waves, diamond dividers, and fine arrows.
  Floral outline artwork is adapted from [Tabler Icons](https://github.com/tabler/tabler-icons)
  under the MIT license, included in the shape picker's Artwork credits. Self-contained SVG import supports
  up to `64 KB`. Imported SVGs retain their colors; `currentColor` paths can use the shape fill
- Shapes have a dedicated Style panel with fill/line color, opacity, solid/dashed/dotted
  borders or lines, thickness, and shadow color, opacity, blur, and offsets. Shadows follow
  the artwork rather than its rectangular frame. Styles persist in projects, templates,
  and exports; older documents receive compatible defaults
- **Shape / SVG** includes six white photo frames with transparent openings: instant print,
  photo booth, film negative, postage stamp, heart window, and ripple
- **Grids** includes two/three columns, two rows, four/six slots, a feature layout,
  and a rounded photo frame. Imported media fills slots without changing their layout
- Full hex, hue, saturation, brightness, and alpha color selection for backgrounds, shape
  fills, and media border/shadow colors, with live preview and one undo step per slider drag
- Layer visibility, locking, duplication, deletion, and front/back ordering in Layers, with
  Delete available on each layer row and on the selected layer. Layers uses a taller,
  scrollable sheet for up to 200 layers; New layer and layer actions fit without scrolling
- Bottom controls stay inside the safe area, and tapping empty canvas or surrounding workspace
  deselects the current layer without intercepting media gestures
- `3:4`, `4:5`, `9:16`, `3:2`, and `1:1` canvases
- Undo and redo for document edits
- Device-local project persistence
- Tapping a Home or Projects card opens it directly; Duplicate, Export JSON, and Delete are
  visible card actions, with a branded deletion confirmation instead of an overflow popup
- Home uses the bundled app icon and provides View all beside Quick starts to open Templates
- Search templates by name, category, or tag, and filter by aspect ratio and total media
  tiles across all slides
- Native-driven screen, card, toolbar, and sheet transitions respect reduced-motion settings.
  App notifications use non-blocking branded banners; confirmations use dismissible in-app
  sheets. OS permissions, media pickers, and share sheets remain system-managed
- 16 full-bleed feed, story, and carousel templates with photo selection tips. Panorama swipe
  spans two slides with the same photos; Gallery fits nine vertical shots in one story
- Stock photos appear only in template previews. **Use template** opens the media picker to
  fill the layout. Cancel or select fewer files, then tap any empty slot to fill it later
- Lossless PNG and hardware-encoded H.264 exports
- Standard `1080 px` and Max `2160 px` width presets, with Max selected by default

The editor mounts only the active tool sheet, nearby page canvases, and relevant layers. Live
transforms are coalesced per animation frame without rerendering unchanged media content.
Video sources load asynchronously, wait for playback readiness before seeking, and report playback
errors within the canvas. Nearby pages share a preview clock for video and text animations, and export waits for video readiness
and the first rendered frame rather than recording loading/error UI. Circular borders cap dot
density to bound rendering work. Gesture responders are created only for the selected, unlocked
layer, unchanged saves are skipped, and slider edits are saved at gesture completion.
Template IDs, page counts, and canvas ratios are preserved. Older documents receive defaults
for new style fields. Media style measurements use design pixels at a `390 px` page width,
scaling consistently across the editor, thumbnails, and export previews.
Scale and canvas-ratio changes preserve proportions within the document's frame-size limits;
page-size presets that cannot preserve both their exact size and proportions show an in-app notice.

If media does not supply usable dimensions, Ratios imports it into a default Free frame and shows
an in-app notice instead of aborting the batch. Existing template frames are never resized merely
by replacing their media.

Export height is derived from the active ratio:

| Ratio | Standard | Max |
|---|---:|---:|
| `3:4` | `1080 × 1440` | `2160 × 2880` |
| `4:5` | `1080 × 1350` | `2160 × 2700` |
| `9:16` | `1080 × 1920` | `2160 × 3840` |
| `3:2` | `1080 × 720` | `2160 × 1440` |
| `1:1` | `1080 × 1080` | `2160 × 2160` |

## JSON documents

Projects and templates use the same schema. The `documentType` field is either `collage-project` or `collage-template`. Exports contain the complete normalized document, including canvas settings, requirements, layers, transforms, timing, playback, text style, animations, guides, and metadata.

Imports may be compact. Missing optional properties receive safe defaults, while malformed values, duplicate layer IDs, unsupported ratios, and unknown layer types are rejected. See `examples\minimal-template.ratios.json`.

Project JSON preserves references to media stored by Ratios on the current device. Template export removes device-local media while retaining media slots, layout, styles, and requirements so the design can be reused or shared.

## Remote template repository

Set `EXPO_PUBLIC_TEMPLATE_REPOSITORY_URL` or configure the URL in the app. The URL can point directly to a template JSON file or to a directory containing `index.json`.

```json
{
  "schemaVersion": 1,
  "name": "My Ratios templates",
  "templates": [
    "portrait.ratios.json",
    "story.ratios.json"
  ]
}
```

Manifest entries may also contain inline template objects. Relative file paths are resolved against the manifest URL.
