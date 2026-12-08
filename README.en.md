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

**AfterSwing** (随挥笔记) is a mobile-first tennis training app, aimed first at amateur players in mainland China, with a Chinese interface. It brings three things together: a training diary that is as quick to fill in as the fitness log app 训记 (Xunji), a technical library maintained and reviewed by the author, and an AI coach. The coach's answers and training plans are grounded in that library (retrieval-augmented generation, RAG) and in your own diary and a personal profile that keeps updating.

You use your own model account or API key; the app does not resell model usage. Without any model you can still keep the diary, read the library and see your statistics.

> **Status**: the step 0 designs are done and the technique taxonomy is drafted; no app or server code has been written yet, only the animation engine and drawing scripts made for the cartoon figure in step 0. `backend/`, `frontend/` and `deploy/` hold the legacy single-owner web MVP (see [docs/legacy-mvp.md](docs/legacy-mvp.md)); step 1 removes the first two and rewrites `deploy/`.

<p align="center">
  <img src="docs/design/v3/png/app-today.png" width="240" alt="Today">
  <img src="docs/design/v3/png/cards-card-phases.png" width="240" alt="Forehand phases">
  <img src="docs/design/v3/png/app-memory.png" width="240" alt="My profile">
</p>
<p align="center">Design mockups (step 0), not app screenshots: Today · Forehand phases · My profile</p>

## ✨ Core Functionality

*   **Training diary** (step 1): log practice as in 训记, and from step 2 match scores and opponents too. By default a set asks only for the category, the number of balls and how many went in, and the calendar shows at a glance which days you trained. Everything can be logged offline and syncs once you are back online. The AI can only add to the diary, never change it; you can edit or delete any entry yourself. From step 3 you can also say one sentence and let the AI split it into a session and sets, which you confirm before it is saved.
*   **Technical library** (steps 2 and 5): 13 categories (forehand, backhand, slice, volley, serve, overhead, return, lob, drop shot, footwork, tactics, fitness, mental), each with 15–30 technique points. Every point explains what goes wrong, how to fix it and how to check yourself, with a cartoon figure animation you can slow down or switch to a phase-by-phase breakdown; tactics use a top-down tactics board, and the mental category uses illustrated cards. The AI drafts the content, the author reviews every point, and it ships with each app version: users and the AI can read it but not change it. Step 2 covers forehand, backhand and serve; step 5 adds the other 10 categories.
*   **Personal profile** (step 3): from your diary, chats and video analyses, the AI keeps an up-to-date picture of you: player details, the current state of each category, goals, physical condition, training conditions and preferences, matches and opponents. Every item links back to the records it is based on; every update is listed under "recent updates" and can be undone; items you have confirmed cannot be changed by the AI, which can only suggest edits.
*   **AI coach and training plans** (step 3): answers your questions from your profile and the library, and builds 1–4 week training plans. You can edit a plan (the AI never overwrites your edits), put it on your calendar and start a planned session with one tap; missed sessions move to the next free day. If your profile records an injury, plans avoid the related movements or reduce their volume; the coach does not diagnose, and suggests seeing a doctor if pain persists.
*   **Video analysis** (step 4): you pick a clip or film one, from the side, one stroke at a time. The phone detects your pose and splits the clip into single strokes; the model picks 1–3 main issues from the library, with a cue and a drill, and shows your frame next to the reference figure. The original video stays on your phone; only a few key frames and the skeleton data are uploaded, and you decide whether the result goes into your diary.
*   **Bring your own model** (step 3): nine providers listed as equals (OpenAI, Claude, Grok, DeepSeek, MiniMax, Hunyuan, Gemini, Qwen and Doubao), plus any OpenAI-compatible custom endpoint; OpenAI also supports signing in with a ChatGPT account. The app calls the model directly, and your key stays on your device and never passes through our server.
*   **MCP server** (step 5): your own Claude, ChatGPT, Codex, Gemini and others can, once authorised, read your diary, profile, library and plans, create training records (labelled with the AI they came from), and update your profile and create plans under the same rules as the app; they cannot change or delete existing diary entries, and you can disconnect them in settings at any time.

## 🏗️ Architectural Overview

v1 is a mobile-first, layered system written entirely in TypeScript in one repository. The coach's code runs on your phone or in your browser and calls your chosen model directly: the server never calls a model and never sees your key.

*   **Client tier**: Expo (React Native + expo-router), one codebase for iOS, Android and the web. The phone keeps a local copy in SQLite, so logging works fully offline (AI features need a connection); the web app (step 5) is online only.
*   **Server tier**: Node + Hono, for invite-code sign-up and login, sync, media such as key frames, and the MCP server with its authorisation. It runs on a server in Hong Kong (Docker Compose + Caddy).
*   **Intelligence tier (the coach's brain)**:
    *   **Three API adapters**: OpenAI-compatible Chat Completions, Anthropic Messages and OpenAI Responses, using plain fetch and no vendor SDKs; together they cover all nine providers and custom endpoints.
    *   **Context assembled by fixed rules**: the profile (physical condition always included), the current state of the relevant categories, the retrieved technique points, a 14-day training summary and the last few chat turns. No LangChain and no vector store.
    *   **Structured output**: output formats are defined with zod, and the model returns its result through a tool call, with retries when validation fails; code then checks that every cited point and record really exists. Safety rules such as the injury check live in code, not only in the prompt.
*   **Data tier**:
    *   **PostgreSQL**: accounts, invite codes and logins in plain tables; all synced user content in a single `records` table (kind + JSON), with overwritten versions kept in `record_history`, and a resent change applied only once.
    *   **SQLite on the phone**: the local data and a queue of pending changes, pushed in order once online, followed by a pull of changes made on other devices.
    *   **Technical library**: written in Markdown, checked for format and references at build time, then packed as JSON and shipped with the app.

## 🛠️ Technical Stack

| Component | Technology |
| :--- | :--- |
| **Language** | TypeScript (client, server and shared package in one repository, npm workspaces) |
| **Client** | Expo, expo-router, react-native-svg |
| **Local storage** | expo-sqlite (offline data), expo-secure-store (keys) |
| **Server** | Node, Hono |
| **Database** | PostgreSQL, hand-written SQL migrations, no ORM |
| **Validation** | zod (shared by all three platforms, also used to generate tool-call parameters) |
| **Model APIs** | Chat Completions, Anthropic Messages and Responses adapters, plain fetch |
| **Models** | Brought by the user: OpenAI, Claude, Grok, DeepSeek, MiniMax, Hunyuan, Gemini, Qwen, Doubao, and custom endpoints |
| **External AI access** | MCP (official SDK) + OAuth 2.1 |
| **Video analysis** | MediaPipe pose detection in native iOS and Android modules, on the phone |
| **Content** | Technical library written in Markdown under `content/`, checked by a build script for format and references, then packed as JSON that ships with the app |
| **Animation** | Our own keyframe engine (`packages/core`), with the cartoon figure drawn as SVG |
| **Testing** | vitest; the animation engine uses Node's built-in node:test |
| **Deployment** | Docker Compose (PostgreSQL + API + Caddy), server in Hong Kong |

## 🚀 Roadmap

0.  **Step 0, designs and taxonomy**: the designs are done (16 screens, 12 cartoon card pages, name and icon, light and dark themes; see [docs/design/v3](docs/design/v3/README.md), in Chinese), the [technique taxonomy](content/taxonomy.md) for the 13 categories is drafted (in Chinese), and a [clickable prototype](https://www.frankgqluo.xyz/afterswing/docs/design/v3/prototype.html) opens in a phone browser. The first animation pilots are in progress: three serves and a one-handed backhand.
1.  **Step 1, installable on a phone**: project skeleton, invite-code sign-up, training diary, offline sync and calendar; an Android package, plus a TestFlight build once the Apple developer account is set up. From here on, a new test build roughly every two weeks.
2.  **Step 2, library and animation**: the forehand, backhand and serve library, the cartoon figure and the first animations, the statistics page and match records.
3.  **Step 3, models**: the nine providers and custom endpoints, ChatGPT sign-in, one-sentence logging, coach chat, training plans, the personal profile, and an offline evaluation set.
4.  **Step 4, video analysis**.
5.  **Step 5, completion**: the MCP server, the web app, and the library and illustrations for the other 10 categories.

After step 5, 10–30 invited players start a small private test.

## 📄 License

| Path | License |
| :--- | :--- |
| `content/`: library text, cartoon and illustration assets, animation data (except `content/anim3d/`) | [CC BY-NC 4.0](content/LICENSE) |
| `content/anim3d/`: 3D motion data adapted from Tennis-MoCap ([sources](content/anim3d/README.md)) | [CC BY-SA 3.0](content/anim3d/LICENSE) |
| `docs/design/`: design images and app icons | [CC BY-NC 4.0](content/LICENSE) |
| All other code and docs | [Apache-2.0](LICENSE) |
