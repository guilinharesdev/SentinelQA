---
name: biblioteca-threeui
description: Coloca no site componentes 3D e efeitos prontos da ThreeUI Community (threeui.com, pacote npm @designcodeio/threeui, licença MIT), como fundos animados em WebGL, botões com brilho, tipografia animada, cenas e até páginas inteiras de exemplo. Use quando o usuário pedir um efeito da ThreeUI, um fundo 3D, uma cena Three.js pronta ou um botão/CTA animado num projeto React. Só a parte Community (grátis); a ThreeUI Pro é paga.
---

# Biblioteca: ThreeUI Community

A ThreeUI (threeui.com) tem duas partes:

- **Community (grátis, MIT):** cerca de 100 componentes no pacote `@designcodeio/threeui`: fundos (NebulaBackground, FlowField, ParticleNetwork, WarpFieldBackground...), botões e CTAs (SpinningBorderButton, LiquidMetalButton, PlasmaButton, GradientCta...), tipografia animada (NeonTypography, ParticleWordmark...), cenas e algumas páginas completas (KageLandingPage, CompleteShelfLandingPage...).
- **Pro (PAGO: US$ 199/ano ou US$ 299 vitalício, preços vistos em 09/12/2026):** sites completos, MCP e o comando `npx @designcodeio/threeui-cli add ...`, que exige login com assinatura. **Esta skill não usa nada da Pro.** Se o usuário escolher na galeria um item marcado como Pro, avise que é pago e ofereça uma opção Community parecida.

## Quando usar

- "Quero um fundo 3D", "um botão que brilha", "uma cena Three.js pronta", "aquele efeito da ThreeUI".
- O projeto é React 18 ou 19. Se for HTML puro, avise que o pacote é React; ofereça migrar para Vite + React ou fazer o efeito com GSAP.

## Passo a passo

0. **Precisa mesmo?** Efeito 3D chama muita atenção e pesa. Se o tom do site é calmo ou sóbrio, diga isso ao usuário; "nenhum efeito pronto" é uma resposta válida.
1. **Ajude o usuário a escolher.** Mostre até 3 opções da galeria https://threeui.com que combinem com o pedido, só as que não têm selo Pro, e espere ele escolher.
2. **Instale (uma vez por projeto) e confira se o escolhido veio no pacote:**
   ```bash
   npm install @designcodeio/threeui three
   ls node_modules/@designcodeio/threeui/lib-dist/package-components
   ```
   `three` é dependência obrigatória. Testado com @designcodeio/threeui 1.2.0, three 0.187 e React 19; versões novas podem mudar a lista. Cada arquivo `package-components/<Nome>.js` é importado como `@designcodeio/threeui/components/<Nome>`. Use só nomes dessa lista (o exemplo `AtTheHorizon` do README do pacote NÃO existe na 1.2.0).
3. **Importe por caminho direto** (deixa o site mais leve) e o CSS uma vez:
   ```tsx
   import { NebulaBackground } from "@designcodeio/threeui/components/NebulaBackground";
   import "@designcodeio/threeui/style.css";

   <div className="relative h-[60vh] overflow-hidden"><NebulaBackground /></div>
   ```
   O componente ocupa o tamanho do elemento pai: **dê altura ao pai**, senão ele some.
4. **Ajuste:** muitos efeitos aceitam `hue`, `saturation`, `brightness`, `mode`, `className` e `style`. Veja as props no arquivo `.d.ts` do componente dentro de `node_modules/@designcodeio/threeui/lib-dist/`. Alguns botões têm texto fixo em inglês (o `SpinningBorderButton` mostra "REQUEST DEMO"): se o texto não for configurável, use outro componente ou só como enfeite.
5. **(Avançado) Componentes que são páginas ou cenas HTML** (KageLandingPage, CompleteShelfLandingPage, BestsellersBookShowcase, MengToSketchbookLandingPage, JapaneseTowerLandscape, LandscapeScene, Sketchbook, SparkBadge) carregam um arquivo HTML. Copie de `node_modules/@designcodeio/threeui/lib-dist/assets/` para a pasta `public/` do projeto o arquivo do componente e a pasta de imagens que ele usa, no mesmo caminho (ex.: `landing-pages/kage.html` + `landing-pages/secret-pathways-assets/`). Copiar a pasta `assets/` inteira também funciona (≈47 MB). Os textos dessas páginas são de marcas fictícias e em inglês: para virar o site do usuário, edite o HTML copiado.
6. **Peso:** WebGL pesa. Use 1 efeito 3D por página (de preferência no topo), carregue com `React.lazy` quando estiver abaixo da dobra, e respeite `prefers-reduced-motion`: se `window.matchMedia("(prefers-reduced-motion: reduce)").matches`, não monte o efeito e deixe no lugar um fundo de cor ou degradê suave da marca.
7. **Confira:** `npm run build` e abra o site no navegador (o efeito só aparece com WebGL ativo).

## Regras

- Só Community. Nunca rode o CLI da Pro nem peça login/pagamento.
- Licença: código e imagens da Community são MIT; fontes incluídas são SIL OFL 1.1. Pode usar em site comercial.
