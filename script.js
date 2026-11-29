// Page behaviour: language, the project tabs, skills, counters and the clock. Text is in i18n.js, projects in projects.js.


const storedLang = () => {
  try { const v = localStorage.getItem("lang"); if (v === "en" || v === "fr") return v; } catch (e) {}
  return null;
};
let lang = storedLang() || ((navigator.language || "en").toLowerCase().startsWith("fr") ? "fr" : "en");
const s = (key) => STRINGS[lang][key];
const t = (v) => (v && typeof v === "object" && !Array.isArray(v) ? (v[lang] ?? v.en ?? "") : v);
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
// Hand-written cards first, then the cards built automatically from public GitHub repos.
const PROJECT_LIST = [...PROJECTS, ...(typeof AUTO_PROJECTS !== "undefined" ? AUTO_PROJECTS : [])];
const imgSrc = (src) => src;

const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
};
const link = (href, label, className) => { const a = el("a", className || "", label); a.href = href; a.rel = "noopener"; return a; };
const pad = (i) => String(i + 1).padStart(2, "0");

// A number that counts up when it appears.
const seg = (value, digits) => {
  const text = String(value).padStart(digits || 2, "0");
  const node = el("span", "seg", text);
  node.dataset.target = value;
  return node;
};
const arrow = (dir) => {
  const b = el("button", `tick tick-${dir < 0 ? "l" : "r"}`);
  b.type = "button";
  b.setAttribute("aria-label", s(dir < 0 ? "prevProject" : "nextProject"));
  b.innerHTML = dir < 0
    ? '<svg viewBox="0 0 48 10" aria-hidden="true"><path d="M47 5H2M7 1 2 5l5 4"/></svg>'
    : '<svg viewBox="0 0 48 10" aria-hidden="true"><path d="M1 5h45M41 1l5 4-5 4"/></svg>';
  b.addEventListener("click", () => select((current + dir + PROJECT_LIST.length) % PROJECT_LIST.length));
  return b;
};
function countUp(node) {
  const target = Number(node.dataset.target);
  const width = node.textContent.length;
  if (reducedMotion || !Number.isFinite(target) || target === 0) return;
  const start = performance.now(), duration = 800;
  const frame = (now) => {
    const p = Math.min(1, (now - start) / duration);
    node.textContent = String(Math.round(target * (1 - Math.pow(1 - p, 3)))).padStart(width, "0");
    if (p < 1) requestAnimationFrame(frame);
  };
  node.textContent = "".padStart(width, "0");
  requestAnimationFrame(frame);
}

const pushedAt = {};
const dateText = (i) =>
  pushedAt[i]
    ? `${s("updated")} ${new Date(pushedAt[i]).toLocaleDateString(lang, { month: "short", year: "numeric" })}`
    : t(PROJECT_LIST[i].updated) || "";

const tablist = document.getElementById("tablist");
const panel = document.getElementById("panel");
let current = 0;

// The strip of project names under the showcase: the current one is centred and framed, like the
// links carousel in the hero.
const stripView = document.getElementById("strip-view");
function renderTabs() {
  tablist.replaceChildren(...PROJECT_LIST.map((p, i) => {
    const tab = el("button", "tab", t(p.title));
    tab.type = "button"; tab.id = `tab-${i}`;
    tab.setAttribute("role", "tab");
    tab.setAttribute("aria-controls", "panel");
    tab.setAttribute("aria-selected", String(i === current));
    tab.tabIndex = i === current ? 0 : -1;
    tab.addEventListener("click", () => select(i));
    return tab;
  }));
  panel.setAttribute("aria-labelledby", `tab-${current}`);
  placeStrip();
}
function placeStrip() {
  const tab = document.getElementById(`tab-${current}`);
  if (tab) tablist.style.transform = `translateX(${stripView.clientWidth / 2 - (tab.offsetLeft + tab.offsetWidth / 2)}px)`;
}
addEventListener("resize", placeStrip);
// arrows either side of the strip
document.querySelector(".strip").append(arrow(-1), arrow(1));

// The showcase: the screenshot floating over a lit ring, and a few HUD lines beside it. Short on
// purpose: one sentence, one number, the stack, the code.
function renderPanel() {
  const p = PROJECT_LIST[current], n = PROJECT_LIST.length;

  const shots = p.images && p.images.length ? p.images : p.image ? [p.image] : [];
  const media = el("div", "show-media");
  const shot = el("figure", "shot");
  shot.style.margin = "0";
  const dots = el("div", "dots");
  const setShot = (k) => {
    shot.replaceChildren();
    if (!shots.length) { shot.classList.add("empty"); shot.append(el("span", "hud", s("screenshot"))); return; }
    const img = el("img"); img.src = imgSrc(shots[k]); img.alt = `${t(p.title)} ${k + 1}`; shot.append(img);
    dots.querySelectorAll(".dot").forEach((d, j) => d.setAttribute("aria-current", String(j === k)));
  };
  if (shots.length > 1) shots.forEach((src, k) => {
    const d = el("button", "dot"); d.type = "button"; d.setAttribute("aria-label", `${t(p.title)} ${k + 1}`);
    d.addEventListener("click", () => setShot(k));
    dots.append(d);
  });
  setShot(0);
  media.append(shot, dots);

  const info = el("div", "show-info");
  const kind = p.kind === "solo" ? s("tagSolo") : p.kind === "team" ? s("tagTeam") : "";
  info.append(el("span", "hud", [`${pad(current)} / ${String(n).padStart(2, "0")}`, kind, dateText(current)].filter(Boolean).join("   ·   ")));
  info.append(el("h3", "show-title", t(p.title)));
  info.append(el("p", "show-desc", t(p.description) || ""));
  if (p.stat) {
    const stat = el("div", "show-stat"); const num = seg(p.stat.value, 2);
    stat.append(num, el("span", "what", t(p.stat.label)));
    info.append(stat);
    countUp(num);
  }
  if (p.tech && p.tech.length) info.append(el("p", "hud show-tech", p.tech.join("  ·  ")));
  const actions = el("p", "actions");
  if (p.code) actions.append(link(p.code, s("viewCode"), "btn btn-main"));
  if (p.live) actions.append(link(p.live, s("liveDemo"), "btn"));
  if (actions.childNodes.length) info.append(actions);

  panel.replaceChildren(media, info);
}

function select(i, { focus = false, updateHash = true } = {}) {
  current = i;
  renderTabs(); renderPanel();
  if (focus) document.getElementById(`tab-${i}`).focus();
  if (updateHash) history.replaceState(null, "", `#project-${i + 1}`);
}
tablist.addEventListener("keydown", (e) => {
  const n = PROJECT_LIST.length;
  const next = { ArrowDown: (current + 1) % n, ArrowRight: (current + 1) % n, ArrowUp: (current + n - 1) % n, ArrowLeft: (current + n - 1) % n, Home: 0, End: n - 1 }[e.key];
  if (next === undefined) return;
  e.preventDefault(); select(next, { focus: true });
});

function syncFromHash() {
  const m = location.hash.match(/^#project-(\d+)$/);
  const i = m ? Number(m[1]) - 1 : -1;
  if (i >= 0 && i < PROJECT_LIST.length) { select(i, { updateHash: false }); document.getElementById("projects").scrollIntoView(); }
}
window.addEventListener("hashchange", syncFromHash);

PROJECT_LIST.forEach((p, i) => {
  if (!p.repo) return;
  fetch(`https://api.github.com/repos/${p.repo}`)
    .then((r) => (r.ok ? r.json() : Promise.reject()))
    .then((data) => { pushedAt[i] = data.pushed_at; if (i === current) renderPanel(); })
    .catch(() => {});
});

function renderSkills() {
  document.getElementById("skills").replaceChildren(...SKILL_GROUPS.map((g) => {
    const row = el("div"); row.append(el("dt", "", t(g.label)), el("dd", "", g.items.join(", "))); return row;
  }));
}

function setNumber(id, value, digits) {
  const node = document.getElementById(id);
  const text = String(value).padStart(digits, "0");
  node.textContent = text; node.dataset.ghost = text.replace(/\d/g, "8"); node.dataset.target = value;
}
const clock = document.getElementById("clock");
function tick() {
  const text = new Intl.DateTimeFormat("en-GB", { timeZone: "America/Toronto", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false }).format(new Date());
  clock.textContent = reducedMotion ? text.slice(0, 5) : text;
  clock.dataset.ghost = clock.textContent.replace(/\d/g, "8");
}

function applyLang() {
  document.documentElement.lang = lang;
  document.querySelectorAll("[data-i18n]").forEach((n) => { n.textContent = s(n.dataset.i18n); });
  document.querySelectorAll("[data-i18n-html]").forEach((n) => { n.innerHTML = s(n.dataset.i18nHtml); });
  document.querySelectorAll("[data-i18n-label]").forEach((n) => n.setAttribute("aria-label", s(n.dataset.i18nLabel)));
  document.querySelectorAll("[data-lang]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.lang === lang)));
  if (window.placeCarousel) placeCarousel();
  // The résumé comes in both languages: the link follows the language of the page.
  document.querySelectorAll("[data-resume]").forEach((a) => { a.href = lang === "fr" ? "resume.pdf" : "resume-en.pdf"; });
  const n = PROJECT_LIST.length;
  document.getElementById("projects-count").textContent = `${n} ${n === 1 ? s("projectOne") : s("projectMany")}`;
  renderTabs(); renderPanel(); renderSkills();
}
document.querySelectorAll("[data-lang]").forEach((b) => b.addEventListener("click", () => {
  lang = b.dataset.lang;
  try { localStorage.setItem("lang", lang); } catch (e) {}
  applyLang();
}));

// Hero links carousel. The centred link is the active one. Clicking a side link (or an arrow) slides it
// to the centre; clicking the centred link follows it. Tabbing through the links centres each in turn.
(function carousel() {
  const car = document.getElementById("carousel");
  if (!car) return;
  const track = car.querySelector(".car-track");
  const items = [...track.children];
  let active = Math.max(0, items.findIndex((li) => li.classList.contains("on")));
  let pointing = false;
  const place = () => {
    items.forEach((li, i) => li.classList.toggle("on", i === active));
    const li = items[active];
    track.style.transform = `translateX(${car.clientWidth / 2 - (li.offsetLeft + li.offsetWidth / 2)}px)`;
  };
  const go = (i) => { active = (i + items.length) % items.length; place(); };
  items.forEach((li, i) => {
    const a = li.querySelector("a");
    a.addEventListener("pointerdown", () => { pointing = true; });
    a.addEventListener("click", (e) => { pointing = false; if (i !== active) { e.preventDefault(); go(i); } });
    a.addEventListener("focus", () => { if (!pointing && i !== active) go(i); });
  });
  document.querySelectorAll("[data-car]").forEach((b) => b.addEventListener("click", () => go(active + Number(b.dataset.car))));
  addEventListener("keydown", (e) => {
    if (scrollY > innerHeight * 0.5 || e.target.closest("input,textarea,[role=tablist]")) return;
    if (e.key === "ArrowRight") go(active + 1);
    else if (e.key === "ArrowLeft") go(active - 1);
  });
  addEventListener("resize", place);
  window.placeCarousel = place;
})();

document.getElementById("year").textContent = new Date().getFullYear();
tick(); setInterval(tick, reducedMotion ? 30000 : 1000);
// The bar is see-through over the hero and turns frosted once the page scrolls.
const nav = document.querySelector(".nav");
const navState = () => nav.classList.toggle("scrolled", scrollY > 24);
addEventListener("scroll", navState, { passive: true }); navState();
applyLang();
syncFromHash();

