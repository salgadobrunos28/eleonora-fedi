/*
  eleonorafedi.com: interações carregadas no Cargo.

  O Cargo muda de página sem recarregar, por isso o que depender do conteúdo
  da página corre em init() e volta a correr quando o conteúdo muda.
*/
(function () {
  function init() {
    document.documentElement.classList.add("fedi");
  }

  init();

  var timer = null;
  new MutationObserver(function () {
    clearTimeout(timer);
    timer = setTimeout(init, 100);
  }).observe(document.body, { childList: true, subtree: true });
})();
