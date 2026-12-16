# eleonora-fedi

Design de eleonorafedi.com. O conteúdo (páginas, textos, imagens) continua no Cargo e é editado lá. Este repositório guarda só o CSS e o JS do design, publicados no GitHub Pages e carregados pelo Cargo.

## Estrutura

```
cargo/snippet.html   o que se cola no Cargo, uma vez
cargo/loader.js      lê version.json e liga o CSS e o JS com ?v=N
css/fedi.css         design
js/fedi.js           interações
js/devices.js        tela de dispositivos (three.js, isometria)
js/models.js         um construtor por dispositivo (cápsula, plintos...)
css/devices.css      tela, legendas, ficha
js/pavilion.js       primeira proposta (pavilhão em CSS 3D), posta de parte
vendor/              three.js 0.170 (MIT)
prototype/           protótipos com os dados tirados do site
version.json         número da versão publicada
tools/bump-version.sh
```

## Ligar ao Cargo

Colar o conteúdo de `cargo/snippet.html` em modo HTML numa página que apareça em todas as outras (a página fixada do cabeçalho). A partir daí o Cargo não precisa de ser mexido.

`?fedi=off` no fim de qualquer endereço do site mostra-o sem o novo design.

## Atualizar

1. Editar `css/fedi.css` ou `js/fedi.js`.
2. `sh tools/bump-version.sh`
3. Commit e push. O GitHub Pages publica em cerca de um minuto; o site passa a usar a nova versão no carregamento seguinte.

## Notas sobre o DOM do Cargo

- Imagens: `media-item`, com a imagem em Shadow DOM, acessível com `media-item::part(media)`.
- Grelha: `column-set` com `column-unit` (atributos `span` e `slot`).
- Ícones: `text-icon[icon="..."]`.
- O Cargo muda de página sem recarregar: o JS volta a correr quando o conteúdo muda (MutationObserver em `js/fedi.js`).
