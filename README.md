# TFD Lobby — Game Module Developer Guide & Skeleton

This repository (`tfd-game-template`) is a standalone starter kit for building a self-contained game module for **The Flying Dutchmen Lobby ([`tfd-lobby`](https://github.com/joshnishikawa/tfd-lobby))**.

For a live, playable reference game that exercises every lobby feature, see [`tic-tac-toe` in the `tfd-lobby` repository](https://github.com/joshnishikawa/tfd-lobby/tree/main/game_modules/tic-tac-toe).

> **WARNING — DO NOT EDIT `dev/`**
> The `dev/` folder is a local test harness that simulates the production `tfd-lobby` shell so you can build and test without cloning `tfd-lobby`. **The production lobby ignores `dev/` completely.** Do **not** modify files inside `dev/` or depend on anything custom in `dev/` — doing so can break compatibility when your game is deployed to the live lobby.

---

## Quick Start (For Game Developers)

You do **not** need access to the production server, and you do **not** need to clone `tfd-lobby` locally.

### 1. Fork / Use This Template & Set Your Game ID
1. Click **Use this template** (or **Fork**) on [`joshnishikawa/tfd-game-template`](https://github.com/joshnishikawa/tfd-game-template) and clone your new repository locally.
2. Choose a unique lowercase slug (`lowercase-alphanumeric-hyphens`, e.g. `my-game`) and update it in three places:
   - `game.json` → `"id": "my-game"`
   - `game.js` → `name: 'my-game'`
   - `client.js` → `const GAME_ID = 'my-game';`
3. Set `"status": "active"` in `game.json`. *(The template ships with `"status": "inactive"` so it isn't loaded accidentally on the live server.)*

### 2. Develop & Test Locally (Zero Lobby Clone Required)
1. Install dev dependencies and start the built-in local harness:
   ```bash
   npm install
   npm run dev   # auto-restarts on game.js / game.json changes (or: npm start)
   ```
2. Open `http://localhost:4002` in your browser.
3. Use the top **LOCAL DEV** bar to test every configuration:
   - **Player Counts & Modes / Options:** Populated directly from your `game.json` (`playerCounts`, `modes`, or `options`). Pick a combination and click **New Match**.
   - **Multi-Player Seats & Spectator:** Click any **Player 1 / Player 2 / … / Spectator** button to switch seats in place, or click the **pop-out icon** (`↗`) next to a seat to open it in a separate regular browser tab (no Incognito windows required).
   - **Admin Toggle:** Toggle **Admin** on/off to test both admin-only tools (Save/Load State, Arrange Components, DevTools) and the regular player toolbar.
   - **Headless Logic Testing:** You can also test `game.js` directly in Node for any `numPlayers` and `setupData` using `boardgame.io/client`.

### 3. Deploy & Keep Updated via GitHub Webhooks
Once your game is ready for review on the live lobby:
1. Share your GitHub repository URL with the lobby administrator.
2. The lobby administrator clones your repo into the server's `game_modules/<your-game-id>/` and gives you a **Webhook URL** (`https://<lobby-host>/api/webhooks/games/<your-game-id>`) and **Secret**.
3. In your GitHub repo (**Settings → Webhooks → Add webhook**):
   - **Payload URL:** `https://<lobby-host>/api/webhooks/games/<your-game-id>`
   - **Content type:** `application/json`
   - **Secret:** the secret provided by the lobby administrator
   - **Events:** *Just the push event*
4. Every push to your configured branch (default `main`) automatically pulls onto the server:
   - Client/asset changes (`client.js`, `style.css`, `rules.html`, `images/*`) take effect immediately on browser refresh.
   - Server logic/manifest changes (`game.js`, `game.json`) are flagged in the webhook response (`serverReloadRequired: true`) for a lobby restart.
5. **Public Release:** New games stay **Admin Only** on the live lobby until the lobby administrator explicitly sets `"enabled": true` in the server's `games.config.json`.

---

## Lobby Administrator Onboarding Reference

To onboard a developer's repo onto the server (kept private until approved):

```bash
git clone https://github.com/<dev>/<game-repo>.git game_modules/<game-id>
```

Add an entry to `tfd-lobby/games.config.json` (see [`games.config.example.json`](https://github.com/joshnishikawa/tfd-lobby/blob/main/games.config.example.json)):

```json
{
  "<game-id>": {
    "enabled": false,
    "webhookSecret": "<random-hmac-secret>",
    "branch": "main"
  }
}
```

- Keep `"enabled": false` while testing — only admins see the game in the catalog (with an **Admin Only** badge).
- Flip `"enabled": true` when you are ready to make the game public.
- Inspect recent webhook deliveries (admin-only) at `GET /api/webhooks/games/<game-id>/logs`.

---

## Directory Structure & Self-Contained Rule

Every game module **must be 100% self-contained** inside `game_modules/<game-id>/`. Never put game assets in the lobby's `public/` folder.

```
<your-game-repo>/
├── game.json         # [Required] Manifest: players, modes/options, toolbar defaults
├── game.js           # [Required] Server-side boardgame.io Game definition (or game.cjs)
├── client.js         # [Required] Browser UI: mountClient() & unmountClient()
├── style.css         # [Recommended] Scoped stylesheet (loaded inside Shadow DOM)
├── rules.html        # [Recommended] Standalone rulebook opened in the toolbar modal
├── images/           # [Optional] Logos, board art, SVGs, audio, fonts, etc.
│   └── logo.svg
├── package.json      # Local dev runner scripts (`npm run dev`)
└── dev/              # [DO NOT EDIT] Local test harness (ignored by production lobby)
```

All files inside your folder are automatically served at:
```
/game_modules/<game-id>/<relative-path>
```
Relative paths in `game.json` (like `"images/logo.svg"` or `"rules.html"`) are resolved automatically by the lobby.

---

## Core Platform Rules

1. **Shadow DOM Isolation:** The lobby mounts your game inside an isolated Shadow DOM (`mountRoot`) and loads `style.css` + Bootstrap Icons inside that shadow root.
   - Always query elements with `container.querySelector(...)` — **never** `document.getElementById(...)` for game elements.
   - Use delegated event listeners on `container` instead of global `window.*` click handlers or inline `onclick="..."` attributes.
2. **Clean Teardown (`unmountClient`):** Export both `mountClient` and `unmountClient` on `window.GameModules['<game-id>']`. In `unmountClient()`, disconnect your socket, clear intervals/timers, remove `window` event listeners, and close any `AudioContext`.
3. **Scrollable Board / Zoom Rule:** `.game-mount-root` is `overflow: auto`. When zoom is enabled, never lock your root container to `height: 100%; overflow: hidden;`. Use:
   ```css
   min-height: 100%;
   height: auto;
   flex: 1 0 auto;
   overflow: visible;
   ```
   and apply layout-aware CSS `zoom` (rather than `transform: scale()` on non-panning boards) so players can always scroll to the bottom of the board at any zoom level.

---

## 1. `game.json` — Manifest & Lobby Catalog

`GameLoader` reads `game.json` at server startup to build the lobby catalog, Party Lounge selector, and default in-game toolbar.

| Field | Type | Required | Description |
| :--- | :--- | :---: | :--- |
| `id` | `string` | Yes | Slug matching the folder name and `game.js` `name`. |
| `name` | `string` | Yes | Display name in the catalog and party lounge. |
| `description` | `string` | No | Short summary on the catalog card. |
| `playerCounts` | `number[]` | Yes | Supported player counts, e.g. `[1]`, `[2]`, `[3, 4, 5]`. Single-player `[1]` hides open tables and switches Quick Match to "Play Game". |
| `minPlayers` / `maxPlayers` | `number` | No | Explicit player bounds (inferred from `playerCounts` if omitted). |
| `status` | `string` | Yes | `"active"` to load, `"inactive"` to skip. |
| `version` / `author` / `tags` | `string` / `string[]` | No | Metadata shown/indexed by the lobby. |
| `icon` | `string` | No | Fallback Bootstrap Icons class (e.g. `bi-grid-3x3`) when no image logo is provided. |
| `modes` | `object[]` | No | Mutually exclusive radio variants: `{ id, name, description?, isDefault? }`. Passed to `game.js` as `setupData.mode`. |
| `options` | `object[]` | No | Independent boolean checkboxes: `{ id, name, description?, default? }`. Passed to `game.js` as `setupData.<optionId>`. *(If `options` is non-empty, the catalog renders checkboxes instead of `modes` radios.)* |
| `devTools` | `object[]` | No | Admin-only external links shown on the catalog card and gear menu: `{ name, url, icon?, description?, badge? }`. |
| `toolbar` | `object` | No | Declarative defaults for the shared in-game top toolbar (see below). |

### `toolbar` Manifest Block

```json
"toolbar": {
  "logo": { "src": "images/logo.svg", "alt": "My Game" },
  "manual": { "label": "Rules", "url": "rules.html", "modal": true },
  "zoom": { "min": 0.5, "max": 2, "default": 1 },
  "audio": true,
  "language": true,
  "saveLoad": true,
  "newGame": true,
  "links": []
}
```

- `logo`: Image path string, `{ src, alt?, height? }`, or `{ text, icon? }`. An image `src` is also rendered on the lobby catalog card.
- `manual`: Standalone `rules.html` (or external URL) opened inside the lobby's full-screen modal with **New Tab** and **Close** buttons.
- `zoom`: Defaults to `50%–200%` (`min: 0.5, max: 2, default: 1`). Set `"zoom": false` to hide it (e.g., for 3D games with their own camera zoom).
- `audio` (alias `volume`): Opt-in (`false` by default). Shows the toolbar volume slider & mute button.
- `language`: Opt-in (`false` by default). Shows the `EN` / `日本語` / `ES` selector.
- `saveLoad`: Opt-in (`false` by default). Enables the shared **Save / Load Game State** modal in the admin gear menu (paired with `saveLoad` handlers in `client.js`).
- `newGame`: Opt-in (`false` by default). Shows a **New Game** button in the toolbar wired to direct rematch.
- `links`: Extra toolbar links/buttons: `{ label, icon?, url?, title? }`.

---

## 2. `game.js` — Server State Machine (`boardgame.io`)

Export a CommonJS `boardgame.io` game object (`game.js` or `game.cjs`):

- **`setup(ctx, setupData)`**: Initialize `G`. Read lobby-selected variants from `setupData.mode` and boolean options from `setupData.<optionId>`.
- **`moves`**: Validate inputs and return `INVALID_MOVE` (from `boardgame.io/core`) on illegal moves.
  - Use `{ noLimit: true, move: ({ G }, ...) => { ... } }` for utility/admin moves like `loadSaveState` and `resetBoard` so they don't consume a player's turn move.
- **`playerView`**: If your game has hidden information (hands, draft packs, secret roles), implement `playerView` to mask secret fields for other seats—and **sanitize any `'HIDDEN'` placeholders** inside `loadSaveState`.
- **`endIf({ G, ctx })`**: Return `{ winner: '0' }` (seat string) or `{ draw: true }` when the game ends.
- **`ai.enumerate(G, ctx)`**: Optional list of `{ move, args }` for AI support.

---

## 3. `client.js` — Frontend Lifecycle & Lobby APIs

Register your module globally:

```javascript
window.GameModules = window.GameModules || {};
window.GameModules['my-game'] = {
  mountClient(container, matchConfig) { /* ... */ },
  unmountClient() { /* ... */ },
};
```

### `matchConfig` Passed to `mountClient`

| Property | Description |
| :--- | :--- |
| `gameName` | Transport game ID (`"my-game"`). |
| `matchID` | `boardgame.io` match ID. |
| `playerID` | Seat string (`"0"`, `"1"`, …), or `null` / `undefined` when spectating. |
| `credentials` | Player auth token for `boardgame.io` moves. |
| `playerName` | Local player's display name. |
| `mode` / `setupData` | Selected mode and lobby setup options. |
| `toolbar` | Shared toolbar API (`window.tfdMatchToolbar`). |
| `isAdmin` | `true` if the current user has lobby admin privileges. |

### Socket.IO Protocol

Connect to `${window.location.origin}/${gameName}`:
- On `'connect'`: `socket.emit('sync', matchID, playerID, credentials)` (pass `null` for `playerID` if spectating).
- On `'sync' (mId, syncData)`: Receive initial `syncData.state` (`{ G, ctx, _stateID }`) and `syncData.filteredMetadata || syncData.matchData` (player names/seats).
- On `'matchData' (mId, filteredMetadata)`: Update player roster when opponents join or leave.
- On `'update' (mId, stateData)`: Re-render on every state transition.
- Dispatch moves:
  ```javascript
  socket.emit('update', {
    type: 'MAKE_MOVE',
    payload: { type: moveName, args, playerID: String(playerID), credentials }
  }, currentState._stateID, matchID, String(playerID));
  ```

### Lobby Helpers Available on `window`

- `window.setMatchGameOver(true | false)` — Shows or hides the **Play Again** button in the top toolbar.
- `window.clearActiveMatchState()` — Call when `ctx.gameover` is set so the lobby clears the "Resume Match" banner.
- `window.showToast(message, type)` — Show a lobby toast (`'info'`, `'success'`, `'warning'`, `'error'`).
- `window.lobbyI18n.t(key, opts)` / `window.lobbyI18n.getLanguage()` — Access shared lobby translations.

---

## 4. Integrating Every Shared Toolbar Feature

Do **not** build your own top bar. Configure the lobby's 3-zone toolbar via `matchConfig.toolbar.configure(...)` (omitted keys inherit defaults from `game.json`; pass `null` to hide a default):

```
Left:   [← Lobby] [Play Again*] [#Code] [Zoom Slider]
Center: [Game Logo]
Right:  [Links...] [Manual] [Volume/Mute] [Language] [⚙ Admin DevTools]
```

### Zoom Slider
`game.json` provides a working default zoom slider automatically. To customize or sync with wheel/fit-to-view zoom:
```javascript
toolbar.configure({
  zoom: { min: 0.5, max: 2, step: 0.01, value: boardZoom, onChange: applyZoom, onReset: () => applyZoom(1) }
});
// Call toolbar.updateZoom(val) whenever zoom changes programmatically
```

### Audio & Volume / Mute (`"audio": true`)
The lobby sandboxes `AudioContext` and `<audio>` elements automatically (suspending/pausing them when leaving a match and applying mute/volume). Listen to `tfd-audio-change` to scale Web Audio gain nodes live:
```javascript
window.addEventListener('tfd-audio-change', (e) => {
  const { volume, muted } = e.detail; // volume: 0..1, muted: boolean
});
```

### Live Language Selector (`"language": true`)
Listen to `tfd-language-change` (and `languageChanged`) to re-render localized UI strings immediately when the player switches between `en`, `ja`, and `es`:
```javascript
window.addEventListener('tfd-language-change', (e) => {
  const lang = e.detail.language; // 'en' | 'ja' | 'es'
  reRenderUI();
});
```

### Extra Toolbar Links
```javascript
toolbar.configure({
  links: [
    { id: 'myToggle', label: 'Last Move', icon: 'bi-crosshair2', active: true, onClick: toggleFn },
    { label: 'Reference', icon: 'bi-journal-text', url: 'reference.html' }
  ]
});
```

### Shared Save / Load Game State (Admin-Only, `"saveLoad": true`)
Adds **Save / Load State** to the far-right `⚙` gear menu with browser-saved named snapshots and JSON Copy/Import:
```javascript
toolbar.configure({
  saveLoad: {
    storageKey: 'my-game',
    getState: () => ({ G: currentState.G, phase: currentState.ctx.phase, turn: currentState.ctx.turn }),
    loadState: (snapshot) => sendMove('loadSaveState', [snapshot])
  }
});
```

### Shared Arrange Components (Admin-Only)
Adds **Arrange Components** to the `⚙` gear menu and opens the lobby's draggable floating layout editor (`arrange-tool.js`):
```javascript
toolbar.configure({
  arrange: {
    active, title, onToggle, spots, selectedKeys, onSelect,
    groups, toggles, onNudge, onRotate, onSetAngle, onGroupRotate,
    onScale, onSetScale, onSaveDraft, onResetDraft, onCopyJson, onImportJson,
    view: { label, metrics, onNudge, onRotate, onReset }
  }
});
// Push live selection/coordinate updates without rebuilding the top toolbar:
toolbar.updateArrange(nextArrangeConfig);
```

### Extra Admin Developer Tools
```javascript
toolbar.configure({
  devTools: [
    { label: 'Play Random Move', icon: 'bi-shuffle', onClick: playRandom },
    { label: 'Reset Board', icon: 'bi-arrow-counterclockwise', danger: true, divider: true, onClick: resetBoard }
  ]
});
```

---

## Pre-Release Checklist

- [ ] `id` matches across folder name, `game.json`, `game.js`, and `client.js`
- [ ] `"status": "active"` in `game.json`
- [ ] All assets live inside `game_modules/<game-id>/` (nothing in `public/`)
- [ ] All DOM queries scoped to `container` (no `document.getElementById`)
- [ ] `unmountClient()` cleans up sockets, timers, `window` listeners, and `AudioContext`
- [ ] Root container stays scrollable at 200% zoom (`min-height: 100%; height: auto; overflow: visible`)
- [ ] `setMatchGameOver(true)` and `clearActiveMatchState()` called on `ctx.gameover`
- [ ] Spectator mode (`playerID == null`) renders cleanly without throwing
