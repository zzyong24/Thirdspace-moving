# ShotFun HyperFrames Templates

This folder contains reusable HyperFrames template packages for ShotFun video generation.

Each template is named with the `shotfun-<style-scene>` pattern and includes:

- `template.json`: machine-readable template metadata and default variables.
- `hyperframes.json`: HyperFrames project metadata.
- `index.html`: editable composition entry.
- `README.md`: usage notes, best-fit scenarios, and styling guidance.

## Template Set

| Template | Industry | Visual Promise |
| --- | --- | --- |
| `shotfun-tech-signal-lab` | 科技行业 | Dark signal lab, data panels, network pulses, precise system motion. |
| `shotfun-consumer-pop-shelf` | 消费品行业 | Bright product shelf, bold retail color, offer cards, tactile reveal. |
| `shotfun-kids-wonder-quest` | 儿童 | Playful quest board, big soft shapes, friendly discovery rhythm. |
| `shotfun-science-explainer-board` | 科普 | Editorial science board, hypothesis/evidence/answer flow, clean diagrams. |
| `shotfun-anime-comic-impact` | 动漫行业 | Manga panels, speed-line energy, episode hook and character cards. |

## Shared Runtime

Each `index.html` inlines the shared base CSS and runtime so a template directory can render independently in HyperFrames. The source copies live in `shared/shotfun-template-base.css` and `shared/shotfun-template-runtime.js` for future maintenance.

The runtime is seek-driven: it reads scene timing from `.sf-scene[data-start][data-duration]`, staggers `.reveal` elements, updates `.progress-fill`, and responds to the registered HyperFrames GSAP timeline.

## Validation

Run per template:

```bash
npx --yes hyperframes@0.6.91 lint hyperframes-templates/<template>
npx --yes hyperframes@0.6.91 inspect hyperframes-templates/<template> --samples 6
```

Render preview:

```bash
npx --yes hyperframes@0.6.91 render hyperframes-templates/<template> --output /tmp/<template>.mp4 --fps 24 --quality standard
```
