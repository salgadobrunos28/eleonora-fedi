/*
  Carregador do design de eleonorafedi.com.

  O Cargo só tem o snippet de cargo/snippet.html, que nunca muda. Este ficheiro
  lê version.json sem cache e liga css/fedi.css e js/fedi.js com ?v=N, por isso
  cada push chega ao site sem tocar no Cargo.

  Para evitar o site sem estilo enquanto version.json chega, o CSS entra logo
  com a última versão conhecida neste browser (localStorage) e só é trocado se
  houver uma mais recente.
*/
(function () {
  var BASE = "https://salgadobrunos28.github.io/eleonora-fedi/";
  var KEY = "fedi-design-v";

  if (window.__fediLoaded) return;
  window.__fediLoaded = true;

  var known = null;
  try { known = localStorage.getItem(KEY); } catch (e) {}

  function css(v) {
    var link = document.getElementById("fedi-css");
    var href = BASE + "css/fedi.css?v=" + v;
    if (link) {
      if (link.getAttribute("href") !== href) link.setAttribute("href", href);
      return;
    }
    link = document.createElement("link");
    link.id = "fedi-css";
    link.rel = "stylesheet";
    link.href = href;
    document.head.appendChild(link);
  }

  function js(v) {
    if (document.getElementById("fedi-js")) return;
    var s = document.createElement("script");
    s.id = "fedi-js";
    s.src = BASE + "js/fedi.js?v=" + v;
    s.defer = true;
    document.head.appendChild(s);
  }

  if (known) css(known);

  fetch(BASE + "version.json?t=" + Date.now(), { cache: "no-store" })
    .then(function (r) { return r.json(); })
    .then(function (data) {
      var v = String(data.v);
      try { localStorage.setItem(KEY, v); } catch (e) {}
      css(v);
      js(v);
    })
    .catch(function () {
      var v = known || "0";
      css(v);
      js(v);
    });
})();
