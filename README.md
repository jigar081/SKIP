# YouTube Skip

A lightweight Chromium browser extension (Manifest V3) that automatically clicks YouTube's **Skip** / **Skip Ad** button once the countdown finishes and keeps a running count of skipped ads.

## Features

- **Automatic skipping**: Watches the YouTube player and clicks the official **Skip** button only after it becomes visible and clickable.
- **Trusted browser clicks**: Uses the Chrome Debugger API (`Input.dispatchMouseEvent`) from the background service worker so YouTube recognizes the click as a genuine user click, then detaches immediately.
- **Live skip counter**: Tracks both **all-time** and **today's** skipped ads in `chrome.storage.local` with a live-updating popup.
- **One-click toggle**: Turn auto-skip on or off anytime from the toolbar popup.
- **Light & dark theme**: Matches your system color scheme automatically.

## Supported Platforms

- **Works in**: Chromium-based desktop browsers (Chrome, Edge, Brave, Arc) on `www.youtube.com`, `m.youtube.com`, and `music.youtube.com`.
- **Does not work in**: Native YouTube apps (iOS, Android, desktop/TV apps), as they cannot load browser extensions.
- **Unskippable ads**: Ads without a Skip button play normally.

## Installation

1. Clone or download this repository:
   ```bash
   git clone https://github.com/jigar081/SKIP.git
   ```
2. Open `chrome://extensions` in your browser.
3. Enable **Developer mode** (top right).
4. Click **Load unpacked** and select the cloned `SKIP` folder.
5. Reload any YouTube tab that was already open.

## How It Works

```mermaid
flowchart LR
  A[content/skip.js<br/>Watches YouTube player DOM] -->|Button x, y| B[background.js<br/>Attaches debugger & sends trusted click]
  B -->|+1 count| C[chrome.storage.local<br/>Saves total, daily count & toggle]
  C -->|Live update| D[popup/popup.js<br/>Displays count & On/Off switch]
```

1. **`content/skip.js`** observes the YouTube player for the official Skip button, verifies the countdown has ended and the button is unobstructed, and sends the click coordinates to the service worker.
2. **`background.js`** attaches `chrome.debugger` to the tab, dispatches a trusted mouse move/press/release event, detaches immediately, and increments the saved skip counts.
3. **`popup/popup.html`, `popup/popup.css`, `popup/popup.js`** display the running total, today's count, status indicator, and the Auto-skip toggle.

## Project Structure

```text
.
├── manifest.json       # Chrome Extension Manifest V3 configuration
├── background.js       # Service worker handling trusted clicks and counters
├── content/
│   └── skip.js         # YouTube DOM watcher and Skip button detector
├── popup/
│   ├── popup.html      # Toolbar popup markup
│   ├── popup.css       # Popup styling (light & dark mode)
│   └── popup.js        # Popup state, toggle, and live count animation
└── icons/
    ├── icon16.png
    ├── icon48.png
    └── icon128.png
```

## Notes

- Chrome briefly displays a *"YouTube Skip started debugging this browser"* banner while the trusted click is sent, then immediately hides it once detached.
- If Chrome DevTools is open on the YouTube tab, close it — Chrome allows only one debugger attached to a tab at a time.
