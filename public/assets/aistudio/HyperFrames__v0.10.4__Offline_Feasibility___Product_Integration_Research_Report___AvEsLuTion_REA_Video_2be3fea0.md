# **HyperFrames (v0.10.4) Offline Feasibility & Product Integration Research Report — AvEsLuTion REA Video**

Technical Evaluation and Architectural Integration Specification • Date: December 1, 2026

# **Executive Verdict: Can We Use HyperFrames 100% Offline?**

* **Short Answer: Yes — after a one-time local install and model/asset caching step.** [heygen-com/hyperframes](https://github.com/heygen-com/hyperframes) (`v0.10.4`, Apache-2.0, 93.8k+ GitHub stars) is an open-source HTML-to-MP4 engine with zero per-render fees or commercial team-size limits ([HyperFrames FAQ](https://hyperframes.heygen.com/faq)).  
* **Strategic Fit for AvEsLuTion — REA Video**: HyperFrames gates its own [`/reverse-any-video`](https://github.com/heygen-com/hyperframes/blob/main/skills/reverse-any-video/SKILL.md) and `/style-sampling` skills behind a **\$25/month Pro paywall** ([HyperFrames skills.mdx](https://github.com/heygen-com/hyperframes/blob/main/docs/guides/skills.mdx)). Meanwhile, our **AvEsLuTion — REA Video** browser studio already extracts Style DNA (HSV Bhattacharyya adaptive cuts, sparse optical-flow cameras, K-Means++ palettes, Key-to-Fill contrast ratios, and VO-First 2-Gate prompts) 100% offline for free. Pairing **AvEsLuTion — REA Video** (free offline reverse-engineering) with **HyperFrames** (free Apache-2.0 local rendering, Three.js frame sources, WebGL shader transitions, Kokoro-82M TTS, and automated `check` QA) gives us an end-to-end offline video factory without paying for Pro.

# **1\. Strict Offline Feasibility Matrix: What Works Offline vs. Requires Internet**

| Capability | 100% Offline After Setup? | Local Engine / Command | Cloud-Only / Pro Alternative to Skip |
| :---- | :---- | :---- | :---- |
| **HTML/3D Rendering & Export (MP4, MOV, WebM, GIF, PNG)** | Yes (100% Offline) | Local `chrome-headless-shell` \+ FFmpeg streaming via `npx hyperframes render` with `--gpu` hardware encoding (NVENC, VideoToolbox, AMF, VAAPI, QSV) or `render --docker` ([`@hyperframes/producer`](https://hyperframes.heygen.com/packages/producer), [CLI](https://hyperframes.heygen.com/packages/cli)) | `hyperframes cloud render (HeyGen credits), AWS Lambda, GCP Cloud Run` |
| **Visual Preview & Timeline Editor** | Yes (100% Offline) | Local browser editor (`npx hyperframes preview` on port 3002\) and player (`npx hyperframes play` on port 3003\) ([Edit in the browser editor](https://hyperframes.heygen.com/studio), [CLI](https://hyperframes.heygen.com/packages/cli)) | Desktop Studio app requires a free HeyGen account login (HyperFrames FAQ) |
| **Three.js 3D & Canvas Scenes** | Yes (100% Offline) | `window.__hyperframes.registerFrameSource` seek-safe API (`data-no-timeline` \+ explicit `data-duration`) with locally vendored Three.js r186 & CC0 assets ([Frame sources](https://hyperframes.heygen.com/guides/frame-sources), [3D & Colour](https://hyperframes.heygen.com/prompting/color-grading)) | Experimental WebGPU liquid-glass-\* blocks fail silently if no WebGPU adapter exists |
| **Smooth GPU Shader Transitions** | Yes (100% Offline) | 14 built-in WebGL fragment-shader transitions (`whip-pan`, `cinematic-zoom`, `cross-warp-morph`, `light-leak`, `chromatic-split`, `glitch`, etc.) running \~6x faster via page-side WebGL compositor ([`@hyperframes/shader-transitions`](https://hyperframes.heygen.com/packages/shader-transitions)) | None needed |
| **Voiceover (TTS) — Gate 1** | Yes (100% Offline) | Local **Kokoro-82M** TTS via `npx hyperframes tts SCRIPT.md` ([Voice & Audio](https://hyperframes.heygen.com/guides/voice-and-audio), [CLI](https://hyperframes.heygen.com/packages/cli)) | HeyGen cloned voices / cloud TTS |
| **Transcription & Word-Level Captions** | Yes (100% Offline) | Local **Parakeet TDT 0.6B v3** (25 European languages) or **whisper.cpp** via `npx hyperframes transcribe` producing `transcript.json` \+ local caption blocks ([CLI](https://hyperframes.heygen.com/packages/cli), [Captions Catalog](https://hyperframes.heygen.com/prompting/captions-catalog)) | Studio cloud transcription |
| **Background Removal / Cutouts** | Yes (100% Offline) | Local **u2net\_human\_seg** ONNX (\~168 MB) via `npx hyperframes remove-background` exporting alpha VP9 `.webm` or ProRes 4444 `.mov` ([CLI](https://hyperframes.heygen.com/packages/cli)) | None needed |
| **Pre-Render QA Critique Gate** | Yes (100% Offline) | `npx hyperframes lint`, `npx hyperframes check` (runtime errors, layout overlap, WCAG contrast, 9:16 safe zones, `text_over_face`, `blank_span`), and `npx hyperframes snapshot` contact sheets ([CLI](https://hyperframes.heygen.com/packages/cli)) | None needed |
| **Reverse-Engineering & Style DNA** | **Handled by AvEsLuTion — REA Video (100% Offline)** | Our offline browser studio \+ [`JuneYaooo/rea-video`](https://github.com/JuneYaooo/rea-video) (`VIDEO.md`) | HyperFrames /reverse-any-video & /style-sampling (Pro \$25/month) (reverse-any-video SKILL.md) |

# **2\. Air-Gapped / 100% Offline Setup Checklist (Eliminating Hidden Network Calls)**

To deploy HyperFrames within an air-gapped pipeline, execute the following 5 setup steps:

1. **Pin Exact Versions & Prerequisites**: Install **Node.js 22.19+** (required since `v0.10.0` for Undici 8\) and **FFmpeg 5.0+** ([GitHub Releases](https://github.com/heygen-com/hyperframes/releases), [CLI](https://hyperframes.heygen.com/packages/cli)). Install `hyperframes@0.10.4` locally in `package.json` instead of relying on unversioned `npx hyperframes` execution to prevent runtime npm queries ([CLI](https://hyperframes.heygen.com/packages/cli)).  
2. **Disable Telemetry Permanently**: HyperFrames enables PostHog telemetry by default. Explicitly disable telemetry via `npx hyperframes telemetry disable` and export environment flags `HYPERFRAMES_NO_TELEMETRY=1` and `DO_NOT_TRACK=1` ([HyScaler Tutorial](https://hyscaler.com/insights/hyperframes-tutorial/), [CLI](https://hyperframes.heygen.com/packages/cli)).  
3. **Pre-Cache Headless Browser & Local AI Models Once (While Online)**: Execute `npx hyperframes browser ensure` to store `chrome-headless-shell` locally. Migrating from system Chromium to `chrome-headless-shell` reduced measured Docker arm64 render execution times from 33.4s to 14.4s per benchmark data ([HyScaler Tutorial](https://hyscaler.com/insights/hyperframes-tutorial/)). Execute `npx hyperframes models` to pull local weights for Kokoro-82M TTS, Parakeet/whisper.cpp speech models, and the `u2net_human_seg` ONNX vision model.  
4. **Vendor GSAP, Three.js & Fonts Locally**: Default HyperFrames scaffolds pull dependencies from external CDNs (GSAP from `jsdelivr`, fonts from Google Fonts) during rendering ([HyScaler Tutorial](https://hyscaler.com/insights/hyperframes-tutorial/), [iHateReading](https://ihatereading.in/blogs/hyperframes-vs-remotion-make-videos-from-html-with-claude-code)). Bundle `gsap.min.js`, `three.module.min.js`, and local `.woff2` font files directly into project `assets/` directories, mapping paths via `window.__hyperframes.assetUrl("assets/...")` ([Compositions](https://hyperframes.heygen.com/concepts/compositions)).  
5. **Lock Network Isolation**: Set `PRODUCER_RESTRICT_PAGE_NETWORK=true` during local CLI and Docker execution runs ([`@hyperframes/producer`](https://hyperframes.heygen.com/packages/producer)). Bypass the Desktop Studio authentication flow by running the offline web editor via `npx hyperframes preview`.

# **3\. Deep Technical Research Findings: HyperFrames Architecture (v0.10.4)**

## **HTML Composition Schema**

The system entry point is a standard HTML document (`index.html`) declaring top-level composition metadata: data-composition-id, data-start="0", data-width, data-height, data-duration, and data-fps (configurable from 1 to 240 FPS). Modular child scenes encapsulate HTML, CSS, and JS within individual `<template>` files in the compositions/ directory, mounted via data-composition-src attributes with relative path resolution ([HTML schema reference, Compositions)](https://hyperframes.heygen.com/reference/html-schema).

## **Critical Authoring Rules & Pitfalls**

* **45-Second Timeout Trap**: Custom WebGL or frame-driven compositions without built-in timeline bindings MUST specify `data-no-timeline` along with an explicit `data-duration`. Omission causes the render producer to block for 45 seconds while continually polling for non-existent `window.__timelines` objects ([HTML schema reference](https://hyperframes.heygen.com/reference/html-schema), [Troubleshooting](https://hyperframes.heygen.com/help)).  
* **Audio Sync & Stream Routing**: Precision audio alignment requires using `data-media-start` on `<video>` and `<audio>` elements. The underlying FFmpeg audio mixer reads `data-media-start` exclusively; `data-playback-start` is reserved for nested composition hosts ([HTML schema reference](https://hyperframes.heygen.com/reference/html-schema)). Every track element must include a unique `id` attribute to be registered in the audio graph, and video assets containing audio tracks must be flagged with `data-has-audio="true"` ([Voice & Audio](https://hyperframes.heygen.com/guides/voice-and-audio)).  
* **Determinism & Render Performance**: Deterministic output relies on deterministic seeding routines added in `v0.9.25` and virtualized clock management implemented in `v0.9.21` ([Changelog](https://hyperframes.heygen.com/changelog)). Non-deterministic functions such as unseeded `Math.random()`, native `Date.now()`, or direct `.play()` calls break frame reproducibility ([Deterministic Rendering](https://hyperframes.heygen.com/concepts/determinism)). Heavy visual effects like `backdrop-filter` or high-radius `filter: blur()` degrade throughput—increasing a 300-frame 1080p composition render from 9.8s to 25.0s ([Performance Guide](https://hyperframes.heygen.com/guides/performance)). Allocate at least `--shm-size=512m` when operating within Docker containers ([HyScaler Tutorial](https://hyscaler.com/insights/hyperframes-tutorial/)).

## **Late-2026 Engine Updates (v0.10.0–v0.10.4)**

The late-2026 releases established Node 22.19+ as the core runtime baseline, unified frame interaction under a single `window.__hf` / `HfProtocol` bridge contract, introduced single-pass 4K chunked frame capture, tightened bounds checking during automated `check` passes, and integrated Avatar 6 / 6 Turbo model references into cloud media-use definitions ([GitHub Releases, Changelog).](https://github.com/heygen-com/hyperframes/releases)

## [**Operational Ecosystem & Benchmark Nuance**](https://github.com/heygen-com/hyperframes/releases)

[Th](https://github.com/heygen-com/hyperframes/releases)e [`JuneYaooo/rea-video`](https://github.com/JuneYaooo/rea-video) framework recommends delegating programmatic visual scenes generated from `VIDEO.md` or `video/rhythm.md` to HyperFrames execution targets ([rea-video SKILL.md](https://github.com/JuneYaooo/rea-video/blob/main/skills/rea-video/SKILL.md), [workflow.md](https://github.com/JuneYaooo/rea-video/blob/main/docs/en/workflow.md)). Rendering benchmark comparisons between HyperFrames and a custom 40-line Playwright+FFmpeg script show comparable base frame capture times (109s vs 113s for a 45-second 1080x1920 video target) ([iHateReading](https://ihatereading.in/blogs/hyperframes-vs-remotion-make-videos-from-html-with-claude-code)). HyperFrames provides value through integrated verification tooling (`check`, `snapshot`), built-in TTS/caption processing, dynamic audio ducking, and 14 native WebGL transition shaders—offset by an increased agent prompt-context footprint ([Vanja Petreski](https://vanja.io/motion-graphics-claude-code/)).

# **4\. Product Analysis & Recommended Architecture for AvEsLuTion — REA Video (v6)**

```
+-----------------------------------------------------------------------------------+
| STAGE 1: AvEsLuTion — REA Video Browser App (100% Offline)                        |
| Input: Reference Video MP4                                                        |
| Processing: HSV Bhattacharyya Cuts, Optical-Flow Cameras, K-Means++ Palettes      |
| Output: STYLE_SPEC.md, VIDEO.md, storyboard_contact_sheet.png, timeline.json      |
+-----------------------------------------------------------------------------------+
                                         |
                                         v
+-----------------------------------------------------------------------------------+
| STAGE 2: Gate 1 Clean Voiceover & Local Audio Pipeline                            |
| Processing: Generate VO_SCRIPT_CLEAN.txt -> Offline Kokoro-82M TTS + Whisper      |
| Command: npx hyperframes tts VO_SCRIPT_CLEAN.txt && npx hyperframes transcribe    |
| Output: Local audio asset (.wav / .mp3) + transcript.json (Word Timestamps)       |
+-----------------------------------------------------------------------------------+
                                         |
                                         v
+-----------------------------------------------------------------------------------+
| STAGE 3: Gate 2 Scene Build & Layout Assembly                                     |
| Processing: Generate index.html + Three.js r186 + CatmullRom Centripetal Splines  |
| Integrations: Local CC0 Assets + @hyperframes/shader-transitions (WebGL Shaders)   |
| API Contract: window.__hyperframes.registerFrameSource + data-no-timeline         |
+-----------------------------------------------------------------------------------+
                                         |
                                         v
+-----------------------------------------------------------------------------------+
| STAGE 4: Automated Offline Quality Assurance & GPU Acceleration                   |
| Verification: npx hyperframes check && npx hyperframes snapshot                   |
| Preview/Tweak: npx hyperframes preview (Local Port 3002)                          |
| Render Output: npx hyperframes render --gpu -> Final Rendered MP4 Video           |
+-----------------------------------------------------------------------------------+
```

## **Planned v6 Feature Implementations**

1. **Dual Render Target Toggle**: Integrate a target selector in the UI allowing export switching between `Standalone Playwright + FFmpeg` and `HyperFrames Offline Project`.  
2. **Automated Bundle Scaffolding**: Automatically structure export packages within `rea_style_pack.zip` to generate HyperFrames-compliant `index.html` headers containing required metadata attributes (`data-composition-id`, `data-no-timeline`) and frame source registrations (`registerFrameSource`).  
3. **Integrated CLI Scripting**: Inject pre-configured execution routines into `NEW_STORY_PROMPT.md` and `render_and_mux.sh` to trigger local `hyperframes tts`, `hyperframes check`, and `hyperframes render --gpu` pipelines automatically.

