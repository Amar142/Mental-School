const API_URL = "http://127.0.0.1:8000/predict"; // change the port here if needed
const TIMEOUT_MS = 15000;

const form = document.getElementById("form");
const button = document.getElementById("submit");
const result = document.getElementById("result");

const NUMBERS = ["age", "avg_daily_usage_hours", "daily_unlocks", "study_hours", "physical_activity_hours", "sleep_hours_per_night"];
const INTEGERS = ["age", "daily_unlocks"];
const CHOICES = ["gender", "country", "academic_level", "most_used_platform", "purpose_of_use", "stress_level"];

function readForm() {
  const data = new FormData(form);
  const payload = {};
  CHOICES.forEach((name) => (payload[name] = data.get(name) || ""));
  NUMBERS.forEach((name) => {
    const raw = data.get(name);
    payload[name] = raw === "" ? null : Number(raw);
  });
  return payload;
}

function setError(name, message) {
  const field = form.querySelector(`[data-field="${name}"]`);
  if (!field) return false;
  field.classList.toggle("invalid", Boolean(message));
  field.querySelector(".error").textContent = message;
  return true;
}

function validate(payload) {
  const errors = {};
  CHOICES.forEach((name) => {
    if (!payload[name]) errors[name] = "Choose an option.";
  });
  NUMBERS.forEach((name) => {
    const value = payload[name];
    const input = form.elements[name];
    const min = Number(input.min);
    const max = input.max === "" ? Infinity : Number(input.max);
    if (value === null) errors[name] = "Enter a number.";
    else if (value < min || value > max) {
      errors[name] = max === Infinity ? `Must be ${min} or more.` : `Must be between ${min} and ${max}.`;
    } else if (INTEGERS.includes(name) && !Number.isInteger(value)) errors[name] = "Enter a whole number.";
  });
  return errors;
}

function show(state) {
  result.dataset.state = state;
  if (window.innerWidth <= 800) result.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

function fail(message) {
  document.getElementById("message").textContent = message;
  show("failed");
}

// FastAPI sends 422 errors as { detail: [{ loc: ["body", field], msg }] }
function handleValidation(detail) {
  if (!Array.isArray(detail)) return fail("The server rejected the input.");
  const other = [];
  detail.forEach((item) => {
    const name = item.loc[item.loc.length - 1];
    if (!setError(name, item.msg)) other.push(`${name}: ${item.msg}`);
  });
  fail(other.length ? other.join("\n") : "Check the highlighted fields and try again.");
}

async function predict(payload) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  button.disabled = true;
  show("loading");

  try {
    const response = await fetch(API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    const body = await response.json().catch(() => null);

    if (response.status === 422) return handleValidation(body?.detail);
    if (!response.ok) return fail(`The server returned error ${response.status}. Check the Uvicorn terminal.`);

    const score = body?.predicted_mental_health_score;
    if (typeof score !== "number") return fail("The server response did not include a score.");

    document.getElementById("score").textContent = score.toFixed(2);
    document.getElementById("gauge").style.setProperty("--value", Math.min(Math.max(score, 0), 10));
    document.getElementById("stale").hidden = true;
    show("success");
  } catch (error) {
    fail(error.name === "AbortError"
      ? "The server took too long to respond. Try again."
      : "Could not get a response. Check that the API is running, then look at the Uvicorn terminal: a server crash also shows up here.");
  } finally {
    clearTimeout(timer);
    button.disabled = false;
  }
}

function updateDay() {
  const parts = [
    ["sleep", "Sleep", "sleep_hours_per_night"],
    ["study", "Study", "study_hours"],
    ["social", "Social media", "avg_daily_usage_hours"],
    ["active", "Activity", "physical_activity_hours"],
  ].map(([cls, label, name]) => ({ cls, label, hours: Math.max(Number(form.elements[name].value) || 0, 0) }));

  const total = parts.reduce((sum, p) => sum + p.hours, 0);
  const scale = Math.max(total, 24);
  parts.forEach((p) => (document.querySelector(`#dayBar .${p.cls}`).style.width = `${(p.hours / scale) * 100}%`));

  const legend = parts.map((p) => `<span><b class="${p.cls}"></b>${p.label} ${+p.hours.toFixed(1)} h</span>`).join("");
  const rest = total <= 24
    ? `<span>${+(24 - total).toFixed(1)} h for everything else</span>`
    : `<span>Total is ${+total.toFixed(1)} h, so some activities overlap or a value is off</span>`;
  document.getElementById("dayText").innerHTML = legend + rest;
}

form.addEventListener("input", (event) => {
  setError(event.target.name, "");
  document.getElementById("stale").hidden = false;
  updateDay();
});

form.addEventListener("submit", (event) => {
  event.preventDefault();
  const payload = readForm();
  const errors = validate(payload);
  [...CHOICES, ...NUMBERS].forEach((name) => setError(name, errors[name] || ""));

  const first = Object.keys(errors)[0];
  if (first) {
    form.querySelector(`[data-field="${first}"] input, [data-field="${first}"] select`).focus();
    return;
  }
  predict(payload);
});

updateDay();
