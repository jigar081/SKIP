const DEBUGGER_VERSION = "1.3";
const queues = new Map();
let countChain = Promise.resolve();

chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.local.set({ enabled: true });
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type !== "trusted-click") return;
  const tabId = sender.tab?.id;
  if (tabId == null || !Number.isFinite(message.x) || !Number.isFinite(message.y)) {
    sendResponse({ ok: false, error: "Missing tab or click position." });
    return;
  }

  enqueue(tabId, () => trustedClick(tabId, message.x, message.y))
    .then(() => sendResponse({ ok: true }))
    .catch((error) => sendResponse({ ok: false, error: error?.message || String(error) }));
  return true;
});

function enqueue(tabId, job) {
  const previous = queues.get(tabId) || Promise.resolve();
  const next = previous.then(job, job);
  queues.set(tabId, next);
  next.finally(() => {
    if (queues.get(tabId) === next) queues.delete(tabId);
  });
  return next;
}

function todayKey() {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

function recordSuccess() {
  const job = countChain.then(async () => {
    const today = todayKey();
    const saved = await chrome.storage.local.get({
      skippedTotal: 0,
      skippedToday: 0,
      skippedDay: "",
    });
    const sameDay = saved.skippedDay === today;
    await chrome.storage.local.set({
      skippedTotal: (saved.skippedTotal || 0) + 1,
      skippedToday: sameDay ? (saved.skippedToday || 0) + 1 : 1,
      skippedDay: today,
      lastError: "",
    });
  });
  countChain = job.catch(() => {});
  return job;
}

async function recordError(error) {
  await chrome.storage.local.set({ lastError: error || "Could not click Skip." });
}

async function attach(target) {
  try {
    await chrome.debugger.attach(target, DEBUGGER_VERSION);
  } catch (error) {
    const message = error?.message || String(error);
    if (!/already attached/i.test(message)) throw error;
    await chrome.debugger.detach(target).catch(() => {});
    await chrome.debugger.attach(target, DEBUGGER_VERSION);
  }
}

async function trustedClick(tabId, x, y) {
  const target = { tabId };
  await attach(target);
  try {
    const point = {
      x: Math.round(x),
      y: Math.round(y),
      button: "left",
      clickCount: 1,
      pointerType: "mouse",
    };
    await chrome.debugger.sendCommand(target, "Input.dispatchMouseEvent", {
      ...point,
      type: "mouseMoved",
    });
    await chrome.debugger.sendCommand(target, "Input.dispatchMouseEvent", {
      ...point,
      type: "mousePressed",
      buttons: 1,
    });
    await chrome.debugger.sendCommand(target, "Input.dispatchMouseEvent", {
      ...point,
      type: "mouseReleased",
      buttons: 0,
    });
    await recordSuccess();
  } catch (error) {
    await recordError(error?.message || String(error)).catch(() => {});
    throw error;
  } finally {
    await chrome.debugger.detach(target).catch(() => {});
  }
}
