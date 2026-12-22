# assets

Sprites and `manifest.json`, served as the web app's public folder.

`manifest.json` maps each part id and tier to sprite layers (see `packages/render/src/manifest.ts`
for the schema and docs/SPEC.md, "AI art pipeline"):

- `src`: image path relative to this folder. Art is 128 px per grid cell (`cellPx`).
- `anchor`: the image's pivot, 0..1 of its size. `at`: where that pivot sits, in cells from the
  unrotated footprint's top-left. `z`: draw order within the part.
- `motion`: code-driven animation, `{ "kind": "spin", "turnsPerSecond": n }` for gears and fans,
  `{ "kind": "swing", "amplitudeDeg": a, "periodSeconds": p }` for pendulums. Moving pieces are
  separate layers; the renderer animates them while the machine runs.
- A missing tier falls back to the nearest lower tier. A part with no entry is drawn as flat
  shapes in the spec palette, straight from its collider geometry.

The `garage/source_*.svg` files are placeholder vector art that exercises the pipeline until the
art track delivers PNGs.
