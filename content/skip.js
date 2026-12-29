const SKIP_SELECTORS = [
  ".ytp-skip-ad-button",
  ".ytp-ad-skip-button-modern",
  ".ytp-ad-skip-button",
  ".videoAdUiSkipButton",
  ".ytm-skip-ad-button",
  ".ytm-ad-skip-button-modern",
  ".ytm-ad-skip-button",
];

const SKIP_SELECTOR = SKIP_SELECTORS.join(", ");
const PLAYER_SELECTORS = "#movie_player, .html5-video-player, .ytm-player, ytm-player";
const CLICK_DELAY_MS = 250;
const SUCCESS_COOLDOWN_MS = 4000;
const RETRY_COOLDOWN_MS = 2000;
const SCAN_INTERVAL_MS = 500;
const CLICK_TIMEOUT_MS = 4000;

let enabled = true;
let busy = false;
let armedAt = 0;
let nextAttemptAt = 0;

function clean(value) {
  return (value || "").replace(/\s+/g, " ").trim();
}

function isSkipControl(element, classMatched) {
  const aria = clean(element.getAttribute("aria-label"));
  const text = clean(element.innerText);
  const visible = `${text} ${aria}`;
  if (/visit advertiser|learn more|shop now|install now|download|subscribe/i.test(visible)) return false;
  if (element.disabled || element.getAttribute("aria-disabled") === "true") return false;

  const visibleCountdown = /skip(?:ping)?\s+in\b/i.test(text);
  const ariaCountdown = !text && /skip(?:ping)?\s+in\b/i.test(aria);
  if (visibleCountdown || ariaCountdown) return false;
  if (classMatched) return true;
  return /^skip(?:\s+ads?)?$/i.test(text) || /^skip(?:\s+ads?)?$/i.test(aria);
}

function isVisible(element) {
  if (!(element instanceof HTMLElement)) return false;
  const style = getComputedStyle(element);
  if (style.display === "none" || style.visibility === "hidden") return false;
  if (Number(style.opacity) === 0) return false;
  const rect = element.getBoundingClientRect();
  return (
    rect.width > 8 &&
    rect.height > 8 &&
    rect.bottom > 0 &&
    rect.right > 0 &&
    rect.top < window.innerHeight &&
    rect.left < window.innerWidth
  );
}

function clickableTarget(element) {
  return element.closest("button, [role='button']") || element;
}

function scanRoot(root, found) {
  if (!root?.querySelectorAll) return;
  for (const selector of SKIP_SELECTORS) {
    root.querySelectorAll(selector).forEach((node) => {
      const target = clickableTarget(node);
      found.set(target, true);
    });
  }
  root.querySelectorAll("button, [role='button']").forEach((node) => {
    if (found.has(node)) return;
    const text = clean(node.innerText);
    const aria = clean(node.getAttribute("aria-label"));
    if (/^skip(?:\s+ads?)?$/i.test(text) || /^skip(?:\s+ads?)?$/i.test(aria)) found.set(node, false);
  });
}

function findSkipButtons() {
  const found = new Map();
  const players = [...document.querySelectorAll(PLAYER_SELECTORS)];
  const roots = players.length ? players : [document];
  for (const root of roots) {
    scanRoot(root, found);
    if (root.shadowRoot) scanRoot(root.shadowRoot, found);
  }
  return [...found].map(([element, classMatched]) => ({ element, classMatched }));
}

function clickPoint(button) {
  const rect = button.getBoundingClientRect();
  const fractions = [
    [0.5, 0.5],
    [0.75, 0.5],
    [0.25, 0.5],
  ];
  for (const [fx, fy] of fractions) {
    const x = Math.min(window.innerWidth - 2, Math.max(1, rect.left + rect.width * fx));
    const y = Math.min(window.innerHeight - 2, Math.max(1, rect.top + rect.height * fy));
    const hit = document.elementFromPoint(x, y);
    if (!hit || hit.closest("a[href]")) continue;
    const hitSkip = hit.closest(SKIP_SELECTOR);
    const sameControl =
      hit === button || button.contains(hit) || hitSkip === button || (hitSkip && button.contains(hitSkip));
    if (sameControl) return { x, y };
  }
  return null;
}

function requestClick(point) {
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      resolve({ ok: false, error: "The click did not finish. Reload the YouTube tab and try again." });
    }, CLICK_TIMEOUT_MS);
    chrome.runtime.sendMessage({ type: "trusted-click", ...point }, (response) => {
      clearTimeout(timer);
      const runtimeError = chrome.runtime.lastError;
      if (runtimeError) {
        resolve({ ok: false, error: runtimeError.message });
        return;
      }
      resolve(response || { ok: false, error: "Skip did not get a response." });
    });
  });
}

async function scan() {
  if (!enabled || busy || Date.now() < nextAttemptAt) return;

  const now = Date.now();
  let target = null;
  let point = null;
  for (const candidate of findSkipButtons()) {
    if (!isVisible(candidate.element) || !isSkipControl(candidate.element, candidate.classMatched)) continue;
    const candidatePoint = clickPoint(candidate.element);
    if (!candidatePoint) continue;
    target = candidate.element;
    point = candidatePoint;
    break;
  }

  if (!target || !point) {
    armedAt = 0;
    return;
  }
  if (!armedAt) {
    armedAt = now;
    return;
  }
  if (now - armedAt < CLICK_DELAY_MS) return;

  busy = true;
  nextAttemptAt = now + RETRY_COOLDOWN_MS;
  try {
    const response = await requestClick(point);
    nextAttemptAt = Date.now() + (response?.ok ? SUCCESS_COOLDOWN_MS : RETRY_COOLDOWN_MS);
    if (!response?.ok) {
      await chrome.storage.local.set({
        lastError: response?.error || "Could not click Skip.",
      });
    }
  } catch (error) {
    nextAttemptAt = Date.now() + RETRY_COOLDOWN_MS;
    await chrome.storage.local.set({ lastError: error?.message || String(error) }).catch(() => {});
  } finally {
    busy = false;
    armedAt = 0;
  }
}

function watchEnabled() {
  chrome.storage.local.get({ enabled: true }, (data) => {
    enabled = data.enabled !== false;
  });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && Object.prototype.hasOwnProperty.call(changes, "enabled")) {
      enabled = changes.enabled.newValue !== false;
      if (enabled) scan();
    }
  });
}

function start() {
  watchEnabled();
  let queued = false;
  const observer = new MutationObserver(() => {
    if (queued) return;
    queued = true;
    setTimeout(() => {
      queued = false;
      scan();
    }, 100);
  });
  observer.observe(document.documentElement, { childList: true, subtree: true });
  setInterval(scan, SCAN_INTERVAL_MS);
  document.addEventListener("yt-navigate-finish", () => scan());
  scan();
}

start();
