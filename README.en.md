<h1 align="center">
  随挥笔记 · AfterSwing
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/design/v3/icons/app-mark-dark.svg">
    <img src="docs/design/v3/icons/app-mark-light.svg" height="36" alt="AfterSwing icon">
  </picture>
</h1>

<p align="center"><a href="README.md">中文</a> | <b>English</b></p>

<p align="center">A tennis training diary and AI coach for amateur players</p>

---

## 🎾 Project Vision

**AfterSwing** is a Chinese-language, mobile-first tennis journal for amateur players. Save a note, try one small exercise, then use your feedback to guide the next practice.

The [Expo client](apps/app/) uses shared training schemas and local coaching rules. Run `npm ci` and `npm start` with Node 24, or `npm run export` to bundle for Android, iOS and Web. The [public demo](https://www.frankgqluo.xyz/afterswing/docs/design/v3/prototype.html) stores data locally. Use `npm run pages:prepare` to test and package it before committing both Pages files to main. Supabase sign-in and sync are optional in separately configured builds and still need validation on a live project. See the [handoff](docs/handoff/sync.md).

Try the two [coach previews](https://www.frankgqluo.xyz/afterswing/docs/design/v3/coach-concept.html) with temporary data. They use the app's built-in rules, not a hosted model. With local Qwen weights and a compatible Python environment, run `npm run coach:local` to [start the app and model together](docs/handoff/coach-api.md#一键启动). For a private forwarded Linux session or a separate HTTPS service, see [remote Qwen access](docs/handoff/coach-api.md#异地体验-qwen). The [motion report](docs/motion/motion-quality-report.md) covers 42 strokes and footwork sequences, including the remaining gaps in reference footage.

The separate local Web pilot lives in [journal/](journal/). Run `node scripts/journal.mjs` with Node 24 at the repository root and open `/journal/` on local port 3000. Run `npm test` to check the journal and teaching assets. With the server running, Python Playwright and Chromium can run `python scripts/journal-smoke.py`.

The coach uses local rules for a small set of beginner drills. Optional DeepSeek classification sends the current question when you enter a key and local routing cannot identify a stroke. Speech recognition may use the browser vendor's service. Records stay in this browser's IndexedDB. Export JSON before clearing site data. There is no cloud sync, import, or automatic video analysis in this pilot.

See the [product review and roadmap](docs/product-vision.md), [design reference](docs/design/v3/README.md) and [separate single-owner MVP](docs/legacy-mvp.md).

## 📄 License

| Path | License |
| :--- | :--- |
| `content/`: library text, cartoon and illustration assets, animation data (except `content/anim3d/`) | [CC BY-NC 4.0](content/LICENSE) |
| `content/anim3d/`: 3D motion data adapted from Tennis-MoCap ([sources](content/anim3d/README.md)) | [CC BY-SA 3.0](content/anim3d/LICENSE) |
| `docs/design/`: design images and app icons | [CC BY-NC 4.0](content/LICENSE) |
| All other code and docs | [Apache-2.0](LICENSE) |
