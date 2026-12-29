---
title: AfterSwing · English guide
aliases:
  - AfterSwing README
  - AfterSwing in English
tags:
  - afterswing/guide
---

# AfterSwing · 随挥笔记

[中文](../README.md) · [Documentation](README.md) · [Product and roadmap](product-guide.md)

AfterSwing is a Chinese-language tennis journal for adult recreational players. Save a note after practice, try one drill, and tell the coach what changed. A drill that helped on a slow feed may not help in a fast rally. You can correct the coach’s explanation without marking the drill as tried.

## Try it

- Bookmark or share the [Web app](https://www.frankgqluo.xyz/afterswing/). No login or invitation is required. Old bookmarks redirect here. Notes stay in the same browser profile. Back up training notes under **我的 → 存储** before switching devices or clearing site data.
- The [temporary demo](https://www.frankgqluo.xyz/afterswing/?welcome=1) discards notes on refresh. The [coach previews](https://www.frankgqluo.xyz/afterswing/docs/design/v3/coach-concept.html) use built-in rules, not a hosted model.
- The built-in coach needs no API key. Personal memory is off by default. Giving the app access to training history and sharing a summary with a specific model are separate choices. See [coach settings and privacy](handoff/coach-api.md).
- [Cloud Qwen](../backend/coach/README.md) requires an invitation and a separately configured service. The default public build leaves it off. For local development with compatible Python packages and Qwen weights, run `npm run coach:local` from the repository root. See the [launcher](handoff/coach-api.md#一键启动) and [remote access notes](handoff/coach-api.md#异地体验-qwen).

## Run it locally

The December 29, 2026 development build differs from the public demo. Use the [standalone test build](development.md#独立内测) to check [practice plans](handoff/plan-exchange.md). **开始练习** shows the drill. **保存计划** opens **我的计划** without logging a session. After practice, choose **记录训练** (or **再练一次** if a session is already linked).

With Node 24, run `npm ci` and `npm start` from the repository root. `npm run export` builds the Web, Android and iOS bundles. `npm run pages:prepare` checks and packages the public demo without publishing it. See [development and verification](development.md) for prerequisites and [architecture](architecture.md) for module boundaries and optional sync.

The local Web build includes [forehand video review and retesting](handoff/visual-review.md). The build prepares a checksum-pinned MediaPipe model. The browser runs it locally only when requested. Keeping keyframes, keeping the skeleton, and sending images to a selected provider are separate choices. Video review data, plans and outcomes are device-only, outside note backups. This is not a claim of tennis accuracy or availability on the public site.

The [standalone Web pilot](../frontend/journal/) has its own browser storage. Run `npm run journal` and open `/journal/` on local port 3000. Export JSON before clearing site data. This pilot has no import or cloud sync. If you supply a DeepSeek key, it can send the current question for classification when local rules cannot identify the stroke. Speech recognition may use the browser vendor’s service.

[Lesson sources](../content/wiki/README.md) · [Motion review](motion/motion-quality-report.md) · [Design and prototypes](design/v3/README.md) · [Legacy single-owner app](../tools/legacy/README.md)

## 📄 License

| Path | License |
| :--- | :--- |
| `content/`: library text, cartoon and illustration assets, animation data except the adaptations below | [CC BY-NC 4.0](../content/LICENSE) |
| `content/motion/anim3d/`: 3D motion data adapted from Tennis-MoCap ([sources](../content/motion/anim3d/README.md)) and the [derived films and phase images](../content/media/flat/README.md) | [CC BY-SA 3.0](../content/motion/anim3d/LICENSE) |
| Design images in `docs/design/`, home illustrations and icons in `frontend/assets/` | [CC BY-NC 4.0](../content/LICENSE) |
| Bundled third-party fonts and Three.js | See [font credits and licenses](../frontend/assets/type/README.md) and the [Three.js MIT license](design/v3/viewer3d/vendor/LICENSE) |
| MediaPipe Tasks Vision and Pose Landmarker Full in `frontend/assets/pose/` | [License](../frontend/assets/pose/LICENSE) · [Notice](../frontend/assets/pose/NOTICE) · [Source and version](handoff/visual-review.md#发布和未验证项) |
| All other code and docs | [Apache-2.0](../LICENSE) |
