# Ping’s rainforest identity

Ping is a spectacled caiman from the Socialocca rainforest. The app and mascot both use the name Ping. The landing page introduces him beside the interactive preview, where his glowing eyes still respond to notifications.

## Artwork and typography

- Use the approved river-blue tile from `app-icons/ping.webp` in the Socialocca rainforest handoff. The favicon includes 16, 32, and 48 px exports. The install icons use the existing 192 and 512 px slots with the manifest’s default icon purpose.
- Use the supplied `character-art/ping-face.png` as the source for the transparent mascot portrait and logo lockup. Pair it with the original Ping lettering in white on dark surfaces and deep river ink on light surfaces. The social card combines the tile and wordmark on blue water.
- Use the bundled Geist for headings and controls, with tighter tracking on the landing headline. Keep Geist Mono for channel keys, payloads, and device readouts.

## Color and surfaces

| Role | Dark | Light |
| --- | --- | --- |
| Page | Deep river blue | Pale river mist |
| Cards, dialogs, readout | Blue riverbank | Near-white mist |
| Primary controls and links | Bright water blue with dark ink | Deep water blue with white type |
| Focus and mascot accents | Sunlit olive | Reed olive |
| Device shell | Light olive | Deep olive |

Use blue for primary actions, olive for focus and character details, and a quiet water ripple behind the hero. Keep notification status colors distinct with green for success, amber for warnings, and coral or red for errors. Status labels and icons carry meaning alongside color. The LED presets still color Ping’s reaction display and preview indicator, while links, buttons, and focus rings use the brand palette.

## Motion

Use a double ripple for the initial load and pending channel or email actions. Fade in new pages over 240 ms while preserving the router’s existing anchor and scroll behavior. Provide steady loading rings and immediate page reveals when reduced motion is enabled.
