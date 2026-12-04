# 88×31 Badge Maker

A browser-only editor for animated 88×31 web badges. The interface uses a simple black and white layout with pink accents.

## Features

- 19 starting templates, including five clickable example previews, and the original background, text, border, and animation layers
- Rectangle, circle, rhombus, heart, triangle, trapezoid, parallelogram, polygon, and star layers with editable position, width, height, fill, and border
- Pulse, color fade, color swap, and blink effects for drawing and shape layers
- Cursor drawing with brush sizes, eraser, frame controls, onion skin, and undo
- Image import by file picker, drag and drop, or paste; each image gets its own layer
- Move any layer by dragging with the Move tool or entering exact X/Y offsets
- Real-size and enlarged previews with a timeline
- GIF, PNG, sprite sheet plus CSS, and editable JSON exports
- Browser-local autosave
- Rendering, shape geometry, and starter templates are isolated in separate JavaScript modules.

## Run locally

Open \`index.html\` in a browser, or serve this directory with \`python3 -m http.server 8000\`. The editor has no build step or dependencies.

The layer engine and templates are adapted from the [Dowdy.dev 88×31 Badge Maker](https://dowdy.dev/utilities/badge-maker/). The new interface, direct drawing workflow, and image import were added for this version.
