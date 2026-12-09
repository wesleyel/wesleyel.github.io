(function () {
  "use strict";

  var host = window.location.hostname;
  if (!host || host === "localhost" || host === "127.0.0.1") return;
  if (!document.getElementById("busuanzi_container_site_uv") && !document.getElementById("busuanzi_container_page_pv")) return;

  var s = document.createElement("script");
  s.src = "https://busuanzi.ibruce.info/busuanzi/2.3/busuanzi.pure.mini.js";
  s.async = true;
  document.body.appendChild(s);
})();
