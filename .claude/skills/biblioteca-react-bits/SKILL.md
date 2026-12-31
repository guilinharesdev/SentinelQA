---
name: biblioteca-react-bits
description: Coloca no site animações prontas e gratuitas da React Bits (reactbits.dev), como textos que se montam letra por letra, faíscas no clique, cursores, fundos animados, carrosséis, efeitos 3D. Use quando o usuário pedir um efeito pronto da React Bits, texto animado, fundo animado, efeito de cursor, ou quiser escolher uma animação numa biblioteca em vez de construir do zero num projeto React.
---

# Biblioteca: React Bits

React Bits é uma coleção gratuita de mais de cem animações para React. Cada componente vem em 4 versões, escolhidas pelo final do nome:

| Final | Linguagem | Estilo |
| --- | --- | --- |
| `-TS-TW` | TypeScript | Tailwind |
| `-TS-CSS` | TypeScript | CSS comum |
| `-JS-TW` | JavaScript | Tailwind |
| `-JS-CSS` | JavaScript | CSS comum |

Use a versão que combina com o projeto (Vite + React + TypeScript + Tailwind → `-TS-TW`).

**Grátis:** os componentes do catálogo em https://reactbits.dev.
**Pago (não usar sem o usuário pedir):** "React Bits Pro" (blocos, modelos completos).

**Licença (importante):** MIT + Commons Clause. Pode usar de graça em qualquer site ou produto, inclusive comercial. O que NÃO pode: vender ou redistribuir os componentes em si (um pacote de componentes, um kit de modelos). Por isso esta skill instala direto da fonte oficial, nunca guarda cópia dos componentes.

## Quando usar

- Pedidos como "texto que aparece letra por letra", "faísca quando clica", "fundo com partículas/ondas", "cursor que deixa rastro", "carrossel de logos", "card que brilha".
- O projeto é React. Se for HTML puro, avise que precisa de React; ofereça migrar para Vite + React ou fazer com GSAP (skills `gsap-core` e `gsap-scrolltrigger`).

## Passo a passo

0. **Precisa mesmo?** Se o tom do site é calmo ou sóbrio, um efeito chamativo pode atrapalhar. "Nenhum efeito pronto" é uma resposta válida.
1. **Confira a base.** React + `components.json` na raiz. Se não houver, siga o passo 1 da skill `biblioteca-magic-ui` (Tailwind, atalho `@` e `npx shadcn@latest init -t vite -b radix -p nova --no-monorepo -y`). Para as versões `-CSS` o Tailwind não é obrigatório.
2. **Ajude o usuário a escolher.** Mostre até 3 opções que combinem com o pedido, com o link de cada uma no reactbits.dev (o site mostra a animação ao vivo e as props), e espere ele escolher. Lista de nomes: https://reactbits.dev/r/registry.json.
3. **Instale o escolhido:**
   ```bash
   npx shadcn@latest add @react-bits/<Nome>-TS-TW
   ```
   Exemplos testados: `@react-bits/SplitText-TS-TW`, `@react-bits/ClickSpark-TS-TW`.
   Alternativas oficiais: `npx jsrepo@latest add https://reactbits.dev/r/<Nome>-TS-TW` ou copiar à mão pela aba "Code" do componente no site.
   O CLI cria `src/components/<Nome>.tsx` (fora de `ui/`, diferente da Magic UI; tudo bem) e instala as dependências (por exemplo `gsap`, `@gsap/react`, `motion`, `three`).
4. **Use no site:** a maioria tem exportação padrão: `import SplitText from "@/components/SplitText"`. Leia a interface de props no topo do arquivo antes de usar (ex.: `SplitText` pede `text`, aceita `tag`, `effect`, `delay`; `ClickSpark` envolve a área que solta faíscas).
5. **Encaixe na marca:** troque cores (props como `color`, `sparkColor`), fontes e textos para os do site.
6. **Movimento com responsabilidade:** 1 efeito chamativo por seção. Respeite `prefers-reduced-motion`: com GSAP, use `gsap.matchMedia()` com `"(prefers-reduced-motion: no-preference)"` (skill `gsap-core`); em outros casos, `window.matchMedia("(prefers-reduced-motion: reduce)").matches` para não montar o efeito. Fundos pesados (WebGL/three) só onde fazem diferença e, se possível, carregados com `React.lazy`.
7. **Confira:** `npm run build` e abra o site.

## Atalho opcional (MCP)

Na pasta do projeto: `npx shadcn@latest mcp init --client claude` (cria `.mcp.json` só neste projeto). O registro `@react-bits` fica em `components.json` (o CLI acrescenta sozinho na primeira instalação: `"@react-bits": "https://reactbits.dev/r/{name}.json"`).

## Regras

- Só componentes grátis; nada que peça login ou pagamento.
- Nunca empacote nem venda os componentes da React Bits separados do site.
