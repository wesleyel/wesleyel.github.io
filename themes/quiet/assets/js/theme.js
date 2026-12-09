(function () {
  "use strict";

  var STORAGE_KEY = "quiet-theme";
  var LEGACY_KEY = "rorz-theme";
  var html = document.documentElement;
  var ORDER = ["auto", "light", "dark"];
  var LABELS = {
    auto: "配色：跟随系统（点击切换为日间）",
    light: "配色：日间暖纸（点击切换为夜间）",
    dark: "配色：夜间深墨（点击切换为跟随系统）"
  };

  function getStored() {
    try {
      return localStorage.getItem(STORAGE_KEY) || localStorage.getItem(LEGACY_KEY);
    } catch (e) {
      return null;
    }
  }

  function setStored(theme) {
    try {
      localStorage.setItem(STORAGE_KEY, theme);
      localStorage.setItem(LEGACY_KEY, theme);
    } catch (e) {
      /* ignore */
    }
  }

  function resolvedMode(theme) {
    if (theme === "auto") {
      return window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches
        ? "dark"
        : "light";
    }
    return theme;
  }

  function applyTheme(theme, persist) {
    if (ORDER.indexOf(theme) === -1) theme = "auto";
    html.setAttribute("data-theme", theme);
    if (persist) setStored(theme);

    var cycleBtns = document.querySelectorAll("[data-theme-cycle]");
    cycleBtns.forEach(function (btn) {
      var label = LABELS[theme] || LABELS.auto;
      btn.setAttribute("title", label);
      btn.setAttribute("aria-label", label);
    });

    if (typeof window.syncGiscusTheme === "function") {
      window.syncGiscusTheme(resolvedMode(theme));
    }
  }

  applyTheme(getStored() || html.getAttribute("data-theme") || "auto", false);

  document.querySelectorAll("[data-theme-cycle]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      var cur = html.getAttribute("data-theme") || "auto";
      var next = ORDER[(ORDER.indexOf(cur) + 1) % ORDER.length];
      applyTheme(next, true);
    });
  });

  /* ── Mobile Drawer ──────────────────────────────────────────── */
  var menuBtn = document.querySelector("[data-toggle-menu]");
  var drawer = document.getElementById("mobile-drawer");
  if (menuBtn && drawer) {
    menuBtn.addEventListener("click", function () {
      var open = !drawer.hasAttribute("hidden");
      if (open) {
        drawer.setAttribute("hidden", "");
        menuBtn.setAttribute("aria-expanded", "false");
      } else {
        drawer.removeAttribute("hidden");
        menuBtn.setAttribute("aria-expanded", "true");
      }
    });
  }

  /* ── Clipboard Copy Helper & Code Block Copy Buttons ────────── */
  function copyString(text, onDone) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(onDone).catch(function () {});
      return;
    }
    var area = document.createElement("textarea");
    area.value = text;
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    try {
      document.execCommand("copy");
      onDone();
    } catch (e) {
      /* ignore */
    }
    document.body.removeChild(area);
  }

  function flashButton(btn) {
    var labelEl = btn.querySelector("span") || btn;
    var original = labelEl.textContent;
    btn.classList.add("is-copied");
    labelEl.textContent = "已复制";
    window.setTimeout(function () {
      labelEl.textContent = original;
      btn.classList.remove("is-copied");
    }, 1500);
  }

  document.addEventListener("click", function (event) {
    var copyTextBtn = event.target.closest("[data-copy-text]");
    if (copyTextBtn) {
      copyString(copyTextBtn.getAttribute("data-copy-text") || "", function () {
        flashButton(copyTextBtn);
      });
      return;
    }

    var copySelBtn = event.target.closest("[data-copy]");
    if (copySelBtn) {
      var target = document.querySelector(copySelBtn.getAttribute("data-copy"));
      if (!target) return;
      copyString(target.textContent || "", function () {
        flashButton(copySelBtn);
      });
    }
  });

  document.querySelectorAll(".prose pre").forEach(function (pre) {
    if (pre.classList.contains("mermaid") || pre.closest(".exchange-code-wrap")) return;
    var parent = pre.parentNode;
    var wrapper = document.createElement("div");
    wrapper.className = "code-block-wrap";
    parent.insertBefore(wrapper, pre);
    wrapper.appendChild(pre);

    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "copy-pill code-copy-btn";
    btn.setAttribute("aria-label", "复制代码");
    btn.innerHTML = "<span>复制</span>";
    btn.addEventListener("click", function () {
      var code = pre.querySelector("code");
      var raw = (code || pre).textContent || "";
      copyString(raw, function () {
        flashButton(btn);
      });
    });
    wrapper.appendChild(btn);
  });

  /* ── Desktop TOC Scroll Spy ─────────────────────────────────── */
  var tocLinks = Array.prototype.slice.call(document.querySelectorAll(".toc-rail-nav a[href^='#']"));
  if (tocLinks.length && "IntersectionObserver" in window) {
    var linkById = {};
    var headings = [];
    tocLinks.forEach(function (a) {
      var id = decodeURIComponent(a.getAttribute("href").slice(1));
      var el = document.getElementById(id);
      if (el) {
        linkById[id] = a;
        headings.push(el);
      }
    });

    var setActiveToc = function (id) {
      tocLinks.forEach(function (a) {
        a.classList.toggle("is-active", linkById[id] === a);
      });
    };

    var observer = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            setActiveToc(entry.target.id);
          }
        });
      },
      { rootMargin: "-76px 0px -72% 0px", threshold: 0 }
    );

    headings.forEach(function (h) {
      observer.observe(h);
    });
  }

  /* ── Quick Switcher ("Go to a sheet..." ⌘K) ─────────────────── */
  var switcher = document.getElementById("sheet-switcher");
  var input = document.getElementById("switcher-input");
  var resultsEl = document.getElementById("switcher-results");
  var countEl = document.getElementById("switcher-count");
  if (!switcher || !input || !resultsEl) return;

  var indexData = null;
  var loadingIndex = false;
  var activeFilter = "all";
  var activeIndex = 0;
  var currentMatches = [];

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function loadIndex(cb) {
    if (indexData) {
      cb(indexData);
      return;
    }
    if (loadingIndex) return;
    loadingIndex = true;
    var url = switcher.getAttribute("data-index-url");
    fetch(url)
      .then(function (r) { return r.json(); })
      .then(function (data) {
        indexData = Array.isArray(data) ? data : [];
        loadingIndex = false;
        cb(indexData);
      })
      .catch(function () {
        indexData = [];
        loadingIndex = false;
        cb(indexData);
      });
  }

  function renderResults() {
    if (!indexData) return;
    var q = (input.value || "").trim().toLowerCase();
    var terms = q ? q.split(/\s+/) : [];

    currentMatches = indexData.filter(function (item) {
      if (activeFilter !== "all" && item.section !== activeFilter) return false;
      if (!terms.length) return true;
      var hay = [
        item.title,
        item.desc,
        item.meta,
        item.sectionLabel,
        (item.tags || []).join(" ")
      ].join(" ").toLowerCase();
      return terms.every(function (t) { return hay.indexOf(t) !== -1; });
    });

    if (countEl) {
      countEl.textContent = currentMatches.length + " 项";
    }

    var shown = currentMatches.slice(0, 24);
    if (activeIndex >= shown.length) activeIndex = 0;

    if (!shown.length) {
      resultsEl.innerHTML = '<li class="switcher-empty">没有找到匹配的内容，试试其他关键词。</li>';
      return;
    }

    resultsEl.innerHTML = shown
      .map(function (item, idx) {
        var cls = idx === activeIndex ? "switcher-item is-selected" : "switcher-item";
        return (
          '<li class="' + cls + '" role="option" data-idx="' + idx + '">' +
            '<a href="' + escapeHtml(item.url) + '">' +
              '<span class="switcher-item-main">' +
                '<span class="switcher-item-sec">' + escapeHtml(item.sectionLabel) + "</span>" +
                '<span class="switcher-item-title">' + escapeHtml(item.title) + "</span>" +
              "</span>" +
              '<span class="switcher-item-meta">' + escapeHtml(item.meta) + "</span>" +
            "</a>" +
          "</li>"
        );
      })
      .join("");
  }

  function updateSelection(newIdx) {
    var items = resultsEl.querySelectorAll(".switcher-item");
    if (!items.length) return;
    activeIndex = (newIdx + items.length) % items.length;
    items.forEach(function (el, i) {
      el.classList.toggle("is-selected", i === activeIndex);
    });
    var activeEl = items[activeIndex];
    if (activeEl && activeEl.scrollIntoView) {
      activeEl.scrollIntoView({ block: "nearest" });
    }
  }

  function openSwitcher() {
    switcher.removeAttribute("hidden");
    document.body.style.overflow = "hidden";
    input.focus();
    input.select();
    loadIndex(function () {
      renderResults();
    });
  }

  function closeSwitcher() {
    switcher.setAttribute("hidden", "");
    document.body.style.overflow = "";
  }

  document.querySelectorAll("[data-open-search]").forEach(function (btn) {
    btn.addEventListener("click", openSwitcher);
  });

  document.querySelectorAll("[data-close-search]").forEach(function (btn) {
    btn.addEventListener("click", closeSwitcher);
  });

  switcher.addEventListener("click", function (e) {
    if (e.target === switcher) closeSwitcher();
  });

  switcher.querySelectorAll("[data-filter]").forEach(function (chip) {
    chip.addEventListener("click", function () {
      activeFilter = chip.getAttribute("data-filter") || "all";
      activeIndex = 0;
      switcher.querySelectorAll("[data-filter]").forEach(function (c) {
        c.classList.toggle("is-active", c === chip);
      });
      renderResults();
      input.focus();
    });
  });

  input.addEventListener("input", function () {
    activeIndex = 0;
    renderResults();
  });

  document.addEventListener("keydown", function (e) {
    var isOpen = !switcher.hasAttribute("hidden");
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
      e.preventDefault();
      if (isOpen) closeSwitcher();
      else openSwitcher();
      return;
    }

    if (!isOpen && e.key === "/" && !/^(INPUT|TEXTAREA|SELECT)$/.test((e.target && e.target.tagName) || "") && !(e.target && e.target.isContentEditable)) {
      e.preventDefault();
      openSwitcher();
      return;
    }

    if (!isOpen) return;

    if (e.key === "Escape") {
      e.preventDefault();
      closeSwitcher();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      updateSelection(activeIndex + 1);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      updateSelection(activeIndex - 1);
    } else if (e.key === "Enter") {
      var selectedLink = resultsEl.querySelector(".switcher-item.is-selected a");
      if (selectedLink) {
        e.preventDefault();
        window.location.href = selectedLink.getAttribute("href");
      }
    }
  });
})();
