const enabledInput = document.getElementById("enabled");
const toggleLabel = document.getElementById("toggle-label");
const toggleDetail = document.getElementById("toggle-detail");
const total = document.getElementById("total");
const today = document.getElementById("today");
const status = document.getElementById("status");
const error = document.getElementById("error");

let paintToken = 0;

function todayKey() {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

function formatCount(value) {
  return new Intl.NumberFormat().format(value);
}

function paintCount(element, value) {
  const next = Number(value) || 0;
  const hasPrevious = element.dataset.value !== undefined;
  const previous = hasPrevious ? Number(element.dataset.value) : next;
  element.dataset.value = String(next);
  if (!hasPrevious || previous === next) {
    element.textContent = formatCount(next);
    return;
  }

  const token = ++paintToken;
  const started = performance.now();
  element.classList.remove("bump");
  const step = (now) => {
    if (token !== paintToken) return;
    const progress = Math.min(1, (now - started) / 320);
    const eased = 1 - (1 - progress) ** 3;
    element.textContent = formatCount(Math.round(previous + (next - previous) * eased));
    if (progress < 1) {
      requestAnimationFrame(step);
      return;
    }
    element.classList.add("bump");
  };
  requestAnimationFrame(step);
}

async function render() {
  const settings = await chrome.storage.local.get({
    enabled: true,
    skippedTotal: 0,
    skippedToday: 0,
    skippedDay: "",
    lastError: "",
  });

  const on = settings.enabled !== false;
  const todayCount = settings.skippedDay === todayKey() ? settings.skippedToday || 0 : 0;
  document.body.classList.toggle("is-on", on);
  enabledInput.checked = on;
  status.textContent = on ? "On" : "Off";
  toggleLabel.textContent = on ? "Auto-skip is on" : "Auto-skip is off";
  toggleDetail.textContent = on ? "Clicks Skip when it appears." : "YouTube waits for you.";
  paintCount(total, settings.skippedTotal || 0);
  today.textContent = `${formatCount(todayCount)} today`;
  error.hidden = !settings.lastError;
  error.textContent = settings.lastError || "";
}

enabledInput.addEventListener("change", async () => {
  await chrome.storage.local.set({ enabled: enabledInput.checked });
  await render();
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local") return;
  if (changes.skippedTotal || changes.skippedToday || changes.skippedDay || changes.enabled || changes.lastError) {
    render();
  }
});

render();
