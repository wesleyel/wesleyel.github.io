(function () {
  "use strict";

  var KATEX_CSS = "https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.css";
  var KATEX_JS = "https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.js";
  var KATEX_AUTO = "https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/contrib/auto-render.min.js";

  var prose = document.querySelector(".prose");
  if (!prose) return;
  var text = prose.textContent || "";
  if (text.indexOf("$") === -1 && text.indexOf("\\(") === -1 && text.indexOf("\\[") === -1) {
    return;
  }

  var link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = KATEX_CSS;
  document.head.appendChild(link);

  var s1 = document.createElement("script");
  s1.src = KATEX_JS;
  s1.defer = true;
  s1.onload = function () {
    var s2 = document.createElement("script");
    s2.src = KATEX_AUTO;
    s2.defer = true;
    s2.onload = function () {
      if (typeof window.renderMathInElement === "function") {
        window.renderMathInElement(prose, {
          delimiters: [
            { left: "$$", right: "$$", display: true },
            { left: "\\[", right: "\\]", display: true },
            { left: "$", right: "$", display: false },
            { left: "\\(", right: "\\)", display: false }
          ],
          throwOnError: false
        });
      }
    };
    document.head.appendChild(s2);
  };
  document.head.appendChild(s1);
})();
