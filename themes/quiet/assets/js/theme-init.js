(function () {
  try {
    var saved = localStorage.getItem("quiet-theme") || localStorage.getItem("rorz-theme");
    if (saved === "light" || saved === "dark" || saved === "auto") {
      document.documentElement.setAttribute("data-theme", saved);
    }
  } catch (e) {}
})();
