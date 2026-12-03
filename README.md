# Night Lilies

A single-page, local WebGL 2 botanical study built with Three.js, TypeScript, and Vite. Three lilies unfold over 5.95 seconds and stay open for 12 seconds as the stalks sway, the leaves twist, and the petal tips and stamens flex. The petals then fold over 10 seconds and rest briefly before the next opening. Two smaller buds stay closed throughout this time-lapse loop.

![Night Lilies in the opening camera position](screenshots/opening-view.png)

## Run locally

Use Node.js 20.19+ in the 20.x line, or Node.js 22.12 or later. The following commands work in PowerShell from this directory.

```powershell
npm.cmd ci
npm.cmd run dev
```

Open the local URL printed by Vite. Both `/` and `/night-lilies.html` serve the experience. On macOS and Linux use `npm` in place of `npm.cmd`.

## Production build

```powershell
npm.cmd run build
npm.cmd run preview
```

The build type-checks the application and writes a static site to `dist/`, including both HTML entry URLs, local textures, font files, posters, and license notices. Serve this directory over HTTP.

## Inspect the bouquet

| Control | Action |
| --- | --- |
| Drag or swipe on the bouquet | Orbit horizontally or look down from above and up from beneath |
| Wheel or pinch | Zoom continuously from the full bouquet to a macro view |
| Close-up | Move the camera toward the largest lily at the current orbit angle |
| Double-click a surface | Focus on the selected point on a petal, anther, leaf, or stem |
| Reset view | Restore the opening angle and framing |
| Bloom slider | Scrub to a pose and hold it while inspecting the scene |
| Bloom again | Restart at the current angle, zoom, and palette |
| Focus the canvas and use the keyboard | Arrow keys orbit, `+` and `−` zoom, `C` toggles close-up, `Home` resets, and `Space` controls playback |

For the rear inspection, place the bloom slider halfway along its track, orbit behind the bouquet, and select **Close-up**. Press **Bloom again** to watch the same flower open from that position. The petal backs carry their own pigment, raised dorsal ribs, and edge lighting. [Rear replay, from closed to open](screenshots/rear-replay.png)

Reduced motion starts with the flowers open. The camera responds directly to deliberate input. The renderer sleeps between changes, with sway, drifting particles, and timed playback disabled. If WebGL initialization or texture loading fails, local stills of the bouquet support all three palettes.

## Tune the artwork

| Setting | File and parameters |
| --- | --- |
| Palette, tissue, and pollen | `src/materials.ts` exports `PALETTES`. Change its sRGB colors and the pigment, relief, and transmitted-light shader terms. `src/textures/` contains the local packed maps. Match interface swatches in `src/style.css` and rim tints in `src/garden.ts`. |
| Petal geometry | In `src/tepals.ts`, `makeCorolla` sets inner and outer lengths, widths, arcs, twist, curl, and seeded variation. `surface` builds both faces and the closed perimeter. `ROWS`, `COLS`, and `POSES` control sampling. |
| Composition and motion | In `src/garden.ts`, edit `FLOWERS` and `BUDS` for position, axis, scale, and roll. Adjust each flower's `start` and `UNFOLD_SECONDS` for timing. The timeline length follows those values. The whorl delay and tip release live in `src/tepals.ts`. |
| Stems, leaves, buds, and anthers | In `src/botany.ts`, `foliage` defines leaf attachments, sweep, and width. `makeBranch` builds the stem and moving socket. `closedBud` and `makeHeart` construct the reproductive parts. |
| Camera | In `src/camera.ts`, `HOME`, `FOV`, and `resize` set the opening target and framing. `closeup` sets the inspection distance. `clearance` in `src/garden.ts` keeps the camera outside the flower envelopes. |
| Studio lighting | `LIGHTS` in `src/garden.ts` controls the key, fill, rim, sky, and lower bounce. That file also sets shadow softness and exposure. `src/halation.ts` controls bright-pass extraction and the glow contribution. |

The GPU blends baked petal positions and normals through eight deformation intervals. The UVs and surface thickness follow the moving mesh. The desktop profile adds a quarter-resolution highlight blur. Compact viewports use fewer particles and a smaller shadow map. Sustained slow frames reduce drawing resolution while retaining the full petal meshes and tissue maps. Inactive tabs suspend animation work.

## Browser verification before the postcard redesign

Production output was tested on Windows with Playwright and hardware-accelerated ANGLE/D3D11 on Intel UHD Graphics. The measurements below are animation-frame callback cadence over 6.0–6.2 seconds of active replay after warmup. Headless compositor timing and hardware affect these results.

| Browser and viewport | Average frames/s | 95th-percentile frame interval |
| --- | ---: | ---: |
| Chromium 156.0.8078.4, 1440 × 900 | 115.8 | 8.5 ms |
| Chromium 156.0.8078.4, 390 × 844, touch emulation, DPR 2 | 120.0 | 8.4 ms |
| Chrome 158.0.8127.88, 1280 × 800 | 119.0 | 8.5 ms |
| Edge 158.0.4370.45, 1280 × 800 | 118.2 | 8.5 ms |

The measured desktop canvas used a 950 × 747 drawing buffer. The portrait drawing buffer was 448 × 635. Physical phone performance, Safari, and Firefox are unverified.

Browser checks covered the closed, half-open, open, and settled poses, six orbit directions, the throat and petal edges at macro distance, and a complete rear-view replay. Interaction checks covered all palettes, mid-bloom color changes, repeated replay, pause and scrub, keyboard control, double-click focus, resize, touch drag, and two-finger pinch. Reduced-motion captures stayed pixel-identical at rest. The forced WebGL failure showed the correct still for each palette. The production interaction runs completed without console or page errors.

[Six orbit views](screenshots/orbit-views.png) · [Half-open from behind](screenshots/half-bloom-rear.png) · [Hero close-up](screenshots/hero-close-up.png) · [Violet three-quarter view](screenshots/violet-three-quarter.png) · [Portrait layout](screenshots/portrait.png)

## Assets and licenses

Flower geometry, pigment maps, pollen, particles, interface marks, and fallback renders were generated for this project. Three.js uses the MIT license. Noto Serif Armenian, Noto Sans Armenian, and DM Sans are bundled locally through Fontsource under the SIL Open Font License. The distributed notices are in [public/licenses](public/licenses/).

## Floral postcard redesign

The Armenian heading has two desktop lines and wraps naturally on phones. The native radio group beneath the bouquet offers Մանուշակագույն, Վարդագույն, and Սաթագույն. Each selection changes the petals, rim accent, and faint background glow.

The viewer uses a 21-degree vertical field of view in portrait and 29 degrees in landscape. The camera distance adjusts to fit the full bouquet and remains synchronized with the canvas after resizing. Mobile drawing resolution is capped at 1.85 device pixels per CSS pixel and 1.8 million pixels, with an adaptive reduction under sustained load.

The original mobile rendering used the correct canvas aspect ratio and contained its square poster without stretching. The mismatch came from separate live and square-poster framing, while the 1.15 DPR mobile profile softened the fine detail. The updated posters are rendered directly from the existing bouquet at the same camera and lighting as the viewer. Landscape assets use 8:7 proportions; portrait assets use 4:5 proportions. CSS contains each poster without changing its intrinsic proportions.

On touchscreens, vertical swipes scroll the page, horizontal drags orbit, and two-finger pinches zoom. Keyboard instructions remain associated with the canvas. Reduced motion removes the initial fade, automatic bloom, sway, drifting particles, and camera easing. A forced WebGL failure shows the selected poster with the label Ստատիկ տեսք.

The production build and browser checks cover 360, 390, and 430 pixel portrait widths, 844 × 390 landscape, and 1440 × 900 desktop. All three palettes are checked in 3D and forced static fallback. Chrome uses Pixel 7 touch emulation on Windows. WebKit uses iPhone 13 viewport and touch emulation on Windows. Physical iOS Safari and Android devices are unavailable in this environment. Screenshots in opening-view.png and portrait.png show the redesigned page; the other screenshot files document earlier geometry inspections.