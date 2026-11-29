// Page behaviour: language, the project showcase and its wheel, the hero links wheel, skills and counters. Text is in i18n.js, projects in projects.js.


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

// Real logos (images/icons, from Devicon) for the tools that have one; the rest show as text only.
const ICONS = {
  "php": "php", "laravel": "laravel", "react": "react", "react native": "react", "vite": "vite", "tailwind css": "tailwind",
  "sqlite": "sqlite", "electron": "electron", "graphql": "graphql", "docker": "docker", "c#": "csharp", ".net 8": "dotnet",
  "asp.net": "dotnet", "python": "python", "pytest": "pytest", "git": "git", "javascript": "javascript", "java": "java",
  "c++": "cpp", "mysql": "mysql", "postgresql": "postgresql", "linux": "linux", "sql": "sql"
};
const techList = (names, className) => {
  const ul = el("ul", `tech-list ${className || ""}`);
  names.forEach((name) => {
    const li = el("li");
    const icon = ICONS[name.toLowerCase()];
    if (icon) { const img = el("img"); img.src = `images/icons/${icon}.svg`; img.alt = ""; img.width = img.height = 18; img.loading = "lazy"; li.append(img); }
    li.append(el("span", "", name));
    ul.append(li);
  });
  return ul;
};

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
  b.addEventListener("click", () => stripWheel.step(dir));
  return b;
};

// A looping wheel of items, like a dial: drag it, swipe it or scroll it sideways, and it carries on
// round forever instead of running back to the first item. The item in the middle is the active one;
// the others sit either side, smaller and fainter. Clicking a side item turns the wheel to it;
// clicking the middle one uses it. onSettle(i) runs when the wheel comes to rest on item i.
function makeWheel(view, items, { onSettle = () => {}, gap = 30 } = {}) {
  const n = items.length;
  let pos = 0, target = 0, slot = 160, raf = 0, idle = 0, down = null, dragged = false, widths = [];
  const mod = (k) => ((k % n) + n) % n;
  const wrap = (d) => mod(d + n / 2) - n / 2;        // signed distance round the loop, in [-n/2, n/2)
  const active = () => mod(Math.round(target));
  const measure = () => {
    widths = items.map((el) => el.offsetWidth);
    slot = widths.reduce((a, b) => a + b, 0) / n + gap;   // average step, for dragging
  };
  // centre-to-centre distance between neighbours a and a+1: each item keeps its own width
  const span = (a) => widths[mod(a)] / 2 + gap + widths[mod(a + 1)] / 2;
  function layout() {
    const cx = view.clientWidth / 2, c = Math.floor(pos), f = pos - c;
    const base = -f * span(c);
    items.forEach((el, i) => {
      const k = Math.round(wrap(i - c - 0.5) + 0.5);  // whole steps from item c, either way round
      let x = base;
      if (k > 0) for (let j = 0; j < k; j++) x += span(c + j);
      else for (let j = 1; j <= -k; j++) x -= span(c - j);
      const ad = Math.abs(wrap(i - pos));
      el.style.transform = `translate(${(cx + x).toFixed(1)}px, -50%) translateX(-50%) scale(${(1 - Math.min(ad, 2) * 0.06).toFixed(3)})`;
      el.style.opacity = String(Math.max(0, 1 - ad * 0.3).toFixed(3));
      el.style.visibility = ad > 2.45 ? "hidden" : "";
      el.classList.toggle("on", ad < 0.5);
    });
  }
  function settle() { pos = target = mod(Math.round(target)); layout(); onSettle(active()); }
  function run() {
    cancelAnimationFrame(raf);
    let last = performance.now();
    const frame = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      pos += (target - pos) * (reducedMotion ? 1 : Math.min(1, dt * 9));
      if (Math.abs(target - pos) < 0.002) { settle(); return; }
      layout(); raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
  }
  const goTo = (i) => { target = Math.round(pos + wrap(i - pos)); run(); };
  const step = (dir) => { target = Math.round(target) + dir; run(); };

  view.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    const now = performance.now();
    down = { x: e.clientX, pos, lx: e.clientX, lt: now, v: 0 };
    dragged = false;
  });
  view.addEventListener("pointermove", (e) => {
    if (!down) return;
    const dx = e.clientX - down.x;
    if (!dragged && Math.abs(dx) < 6) return;
    if (!dragged) { dragged = true; view.setPointerCapture(e.pointerId); cancelAnimationFrame(raf); view.classList.add("dragging"); }
    const now = performance.now();
    down.v = (e.clientX - down.lx) / Math.max(1, now - down.lt); down.lx = e.clientX; down.lt = now;
    pos = down.pos - dx / slot; target = pos; layout();
  });
  const release = () => {
    if (!down) return;
    // a flick carries on a little, then lands on the nearest item
    if (dragged) { target = Math.round(pos - (down.v * 160) / slot); view.classList.remove("dragging"); run(); }
    down = null;
  };
  view.addEventListener("pointerup", release);
  view.addEventListener("pointercancel", release);
  view.addEventListener("click", (e) => {
    if (dragged) { e.preventDefault(); e.stopPropagation(); dragged = false; return; }
    const item = items.find((el) => el.contains(e.target));
    if (!item) return;
    const i = items.indexOf(item);
    if (i !== active() || Math.abs(pos - target) > 0.01) { e.preventDefault(); e.stopPropagation(); goTo(i); }
  }, true);
  // sideways scrolling (trackpads, shift + wheel) turns it too; plain vertical scrolling still scrolls the page
  view.addEventListener("wheel", (e) => {
    const dx = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.shiftKey ? e.deltaY : 0;
    if (!dx) return;
    e.preventDefault(); cancelAnimationFrame(raf);
    pos += dx / slot; target = pos; layout();
    clearTimeout(idle); idle = setTimeout(() => { target = Math.round(pos); run(); }, 140);
  }, { passive: false });
  // tabbing to a side item with the keyboard turns the wheel to it
  view.addEventListener("focusin", (e) => {
    const item = items.find((el) => el.contains(e.target));
    if (item && e.target.matches(":focus-visible")) goTo(items.indexOf(item));
  });
  items.forEach((el) => el.querySelectorAll("a").forEach((a) => { a.draggable = false; }));
  addEventListener("resize", () => { measure(); layout(); });
  return {
    goTo, step, active,
    refresh() { measure(); layout(); },
    jump(i) { pos = target = mod(i); measure(); layout(); },
  };
}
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

// The wheel of project names under the showcase. Turning it to a project shows that project.
const tabs = PROJECT_LIST.map((p, i) => {
  const tab = el("button", "tab");
  tab.type = "button"; tab.id = `tab-${i}`;
  tab.setAttribute("role", "tab");
  tab.setAttribute("aria-controls", "panel");
  return tab;
});
tablist.replaceChildren(...tabs);
const stripWheel = makeWheel(document.getElementById("strip-view"), tabs, { onSettle: (i) => { if (i !== current) select(i); } });
document.querySelector(".strip").append(arrow(-1), arrow(1));
// The index beside the heading: all projects in one line, short names, the current one lit.
const shortTitle = (p) => t(p.title).split(":")[0].replace(/ in C#$/, "");
const projectIndex = document.getElementById("project-index");
const indexLinks = PROJECT_LIST.map((p, i) => {
  const li = el("li"); const a = el("a"); a.href = `#project-${i + 1}`;
  a.addEventListener("click", (e) => { e.preventDefault(); select(i); });
  li.append(a); projectIndex.append(li);
  return a;
});
function renderTabs() {
  tabs.forEach((tab, i) => {
    tab.textContent = t(PROJECT_LIST[i].title);
    tab.setAttribute("aria-selected", String(i === current));
    tab.tabIndex = i === current ? 0 : -1;
  });
  indexLinks.forEach((a, i) => {
    a.textContent = shortTitle(PROJECT_LIST[i]);
    if (i === current) a.setAttribute("aria-current", "true"); else a.removeAttribute("aria-current");
  });
  panel.setAttribute("aria-labelledby", `tab-${current}`);
}

// The showcase: the screenshot floating over a lit ring, and a few HUD lines beside it. Short on
// purpose: one sentence, one number, the stack, the code.
function renderPanel() {
  const p = PROJECT_LIST[current], n = PROJECT_LIST.length;

  const shots = p.images && p.images.length ? p.images : p.image ? [p.image] : [];
  const media = el("div", "show-media");
  const shot = el("figure", "shot");
  shot.style.margin = "0";
  const dots = el("div", "dots");
  let cur = 0, img = null;
  // dir: where the new image slides in from (1 = from the right, -1 = from the left, 0 = no slide)
  const setShot = (k, dir = 0) => {
    shot.replaceChildren();
    if (!shots.length) { shot.classList.add("empty"); shot.append(el("span", "hud", s("screenshot"))); return; }
    cur = (k + shots.length) % shots.length;
    img = el("img"); img.src = imgSrc(shots[cur]); img.alt = `${t(p.title)} ${cur + 1}`; img.draggable = false;
    shot.append(img);
    if (dir && !reducedMotion) img.animate([{ transform: `translateX(${dir * 70}px)`, opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 380, easing: "cubic-bezier(0.2, 0.7, 0.2, 1)" });
    dots.querySelectorAll(".dot").forEach((d, j) => d.setAttribute("aria-current", String(j === cur)));
  };
  if (shots.length > 1) shots.forEach((src, k) => {
    const d = el("button", "dot"); d.type = "button"; d.setAttribute("aria-label", `${t(p.title)} ${k + 1}`);
    d.addEventListener("click", () => setShot(k, Math.sign(k - cur)));
    dots.append(d);
  });
  setShot(0);

  // Drag or swipe the screenshot sideways to go through the images; it loops round past the last one.
  if (shots.length > 1) {
    shot.classList.add("swipe");
    let start = null, dragging = false, acc = 0, idle = 0;
    const step = (dir) => setShot(cur + dir, dir);
    shot.addEventListener("pointerdown", (e) => { if (e.button === 0) { start = e.clientX; dragging = false; } });
    shot.addEventListener("pointermove", (e) => {
      if (start === null) return;
      const dx = e.clientX - start;
      if (!dragging && Math.abs(dx) < 6) return;
      if (!dragging) { dragging = true; shot.setPointerCapture(e.pointerId); shot.classList.add("dragging"); }
      img.style.transform = `translateX(${dx}px)`;
      img.style.opacity = String(Math.max(0.35, 1 - Math.abs(dx) / 500));
    });
    const release = (e) => {
      if (start === null) return;
      const dx = e.clientX - start;
      start = null;
      if (!dragging) return;
      shot.classList.remove("dragging");
      if (Math.abs(dx) > 50) step(dx < 0 ? 1 : -1);
      else { img.style.transform = ""; img.style.opacity = ""; }
    };
    shot.addEventListener("pointerup", release);
    shot.addEventListener("pointercancel", release);
    // sideways scrolling on a trackpad flips through them too
    shot.addEventListener("wheel", (e) => {
      if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
      e.preventDefault();
      acc += e.deltaX;
      if (Math.abs(acc) > 60 && !idle) { step(acc > 0 ? 1 : -1); acc = 0; idle = setTimeout(() => { idle = 0; }, 320); }
    }, { passive: false });
  }
  media.append(shot, dots);

  const info = el("div", "show-info");
  const kind = p.kind === "solo" ? s("tagSolo") : p.kind === "team" ? s("tagTeam") : "";
  info.append(el("span", "hud", [`${pad(current)} / ${String(n).padStart(2, "0")}`, kind, dateText(current)].filter(Boolean).join("   ·   ")));
  info.append(el("h3", "show-title", t(p.title)));
  info.append(el("p", "show-desc", t(p.description) || ""));
  if (p.stat) {
    const stat = el("div", "show-stat"); const num = seg(p.stat.value, 1);
    stat.append(num, el("span", "what", t(p.stat.label)));
    info.append(stat);
    countUp(num);
  }
  // what it does, in a few words each
  const facts = t(p.facts);
  if (facts && facts.length) {
    const ul = el("ul", "show-facts");
    facts.slice(0, 3).forEach((f) => ul.append(el("li", "", f)));
    info.append(ul);
  }
  if (p.tech && p.tech.length) info.append(techList(p.tech, "show-tech"));
  const actions = el("p", "actions");
  if (p.code) actions.append(link(p.code, s("viewCode"), "btn btn-main"));
  if (p.live) actions.append(link(p.live, s("liveDemo"), "btn"));
  if (actions.childNodes.length) info.append(actions);

  panel.replaceChildren(media, info);
}

function select(i, { focus = false, updateHash = true } = {}) {
  current = i;
  renderTabs(); renderPanel();
  if (stripWheel.active() !== i) stripWheel.goTo(i);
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
    const dd = el("dd"); dd.append(techList(g.items));
    const row = el("div"); row.append(el("dt", "", t(g.label)), dd); return row;
  }));
}

function applyLang() {
  document.documentElement.lang = lang;
  document.querySelectorAll("[data-i18n]").forEach((n) => { n.textContent = s(n.dataset.i18n); });
  document.querySelectorAll("[data-i18n-html]").forEach((n) => { n.innerHTML = s(n.dataset.i18nHtml); });
  document.querySelectorAll("[data-i18n-label]").forEach((n) => n.setAttribute("aria-label", s(n.dataset.i18nLabel)));
  document.querySelectorAll("[data-lang]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.lang === lang)));
  // The résumé comes in both languages: the link follows the language of the page.
  document.querySelectorAll("[data-resume]").forEach((a) => { a.href = lang === "fr" ? "resume.pdf" : "resume-en.pdf"; });
  renderTabs(); renderPanel(); renderSkills();
  // labels changed width: re-space both wheels
  stripWheel.refresh();
  if (window.heroWheel) heroWheel.refresh();
}
document.querySelectorAll("[data-lang]").forEach((b) => b.addEventListener("click", () => {
  lang = b.dataset.lang;
  try { localStorage.setItem("lang", lang); } catch (e) {}
  applyLang();
}));

// The hero's links wheel: same dial as the projects, with the side arrows and the arrow keys.
(function heroLinks() {
  const car = document.getElementById("carousel");
  if (!car) return;
  const items = [...car.querySelectorAll(".car-track > li")];
  const wheel = makeWheel(car, items);
  wheel.jump(Math.max(0, items.findIndex((li) => li.classList.contains("on"))));
  document.querySelectorAll("[data-car]").forEach((b) => b.addEventListener("click", () => wheel.step(Number(b.dataset.car))));
  addEventListener("keydown", (e) => {
    if (scrollY > innerHeight * 0.5 || e.target.closest("input,textarea,[role=tablist]")) return;
    if (e.key === "ArrowRight") wheel.step(1);
    else if (e.key === "ArrowLeft") wheel.step(-1);
  });
  window.heroWheel = wheel;
})();

// LinkedIn appears in Contacts once its address is set in i18n.js.
if (typeof LINKEDIN_URL === "string" && LINKEDIN_URL) {
  document.querySelectorAll("[data-linkedin]").forEach((a) => { a.href = LINKEDIN_URL; a.hidden = false; });
}
// The bar is see-through over the hero and turns frosted once the page scrolls.
const nav = document.querySelector(".nav");
const navState = () => nav.classList.toggle("scrolled", scrollY > 24);
addEventListener("scroll", navState, { passive: true }); navState();
applyLang();
syncFromHash();

