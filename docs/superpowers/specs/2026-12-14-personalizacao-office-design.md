# Personalização do Office e nome fixo de agentes

Aprovado pelo usuário em 2026-12-14.

## Intenção
Permitir personalizar a identidade visual do escritório (nome exibido, logo principal e cores de fundo separadas para sistema e mapa) e dar um nome fixo a cada agente pelo botão direito na cama nos Apartamentos, substituindo o título mutável do chat em todo o painel.

## Escopo
- **Identidade visual do Office (`office.branding.v1`):**
  - Nome do escritório (padrão `"Shinier Office"`, limite de 60 caracteres): atualiza `<h1>` do painel e `document.title`.
  - Logo principal (imagem local re-codificada em PNG até 160×160 px, máx. 128 KiB): substitui `brand/logo-circulo.png` no cabeçalho e `brand/logo-cubo-nome.png` nas placas da Sala do Chefe e da Sala de Suporte (quando sem projeto vinculado).
  - **Cores de fundo separadas:**
    - Fundo do sistema/interface (`uiBg`, padrão `#15131f`): deriva automaticamente tons da barra lateral, cartões, botões, diálogos, camas, bordas e contraste WCAG AA do texto (tema claro ou escuro automático), preservando exatamente as cores originais quando no padrão.
    - Fundo do mapa (`mapBg`, padrão `#1c1827`): independente de `uiBg`; atualiza fundo do `#viewport`, cor da grade 16×16 (`--map-grid`) e fundo/borda do minimapa (`#minimap`).
  - Restauração individual por item e botão **"Restaurar tudo"**.
- **Nome fixo por agente (`office.agentNames.v1`):**
  - Botão direito em qualquer cama nos Apartamentos (agente dormindo ou acordado) abre menu de contexto com **"Renomear agente…"** e, quando houver nome fixo, **"Usar título do chat"**.
  - Camas permanecem interativas mesmo com o agente acordado (`data-sleeping="true|false"` em vez de `disabled`), permitindo clicar para focar e clicar com botão direito para renomear.
  - Quando o agente tem nome fixo, ele substitui o título do chat em todas as superfícies: etiqueta no mapa, Sala do Chefe, tooltip, aviso de foco (`focus-agent.js`), seletor do Chefe (`customize.js`) e Apartamentos (incluindo mini-etiqueta na cama).

## Fora de escopo nesta etapa
- Pisos, paredes internas e móveis customizáveis das salas (ficam intactos e preservados para a sprint de edição de salas).
- Alteração em tempo de execução do título da aba e do item da barra de status no host do Orca (definidos estaticamente em `plugin/orca-plugin.json` na Host API atual).

## Abordagens consideradas e arquitetura escolhida
1. **Tudo apenas no painel:** descartada para nomes de agentes porque não sincronizaria entre múltiplos painéis nem exporia `customName` no `OfficeSnapshot`.
2. **Tudo trafegando no snapshot:** descartada para o logo porque embutir data URI no `office.state` arriscaria o limite de 256 KiB do canal `panels.post`.
3. **Híbrida sincronizada (escolhida):**
   - **Branding no painel (`storage:own` + espelho síncrono em `localStorage`):** carrega imediatamente sem flicker via `localStorage` e sincroniza com `window.orca.storage` (`office.branding.v1`), funcionando também no modo de demonstração offline.
   - **Nomes fixos sincronizados com o worker:** painel envia RPC `office.agentName.set`, worker valida/persiste em `orca.storage` (`office.agentNames.v1`) com chave canônica `sessionKey(identity ?? id)`, injeta `customName?: string` em cada `OfficeAgent` do snapshot e publica `office.state`. O painel mantém espelho em `localStorage` para atualização otimista imediata e modo demo offline.

## Contrato e esquemas
- `OfficeAgent.customName?: string` em `plugin/src/office-types.ts` (preservado por `limitSnapshot` junto com `identity`).
- RPC `'office.agentName.set'` em `plugin/src/protocol.ts`:
  - Input: `{ agentId: string; identity?: string; name: string | null }`
  - Output: `{ ok: boolean; key?: string; customName?: string }`
- `office.branding.v1`: `{ version: 1, name?: string, logoDataUrl?: string, uiBg?: string, mapBg?: string }`.
- `office.agentNames.v1`: mapa `{ [sessionKey]: string }` (até 500 entradas, nomes de até 60 code points sem caracteres de controle).

## Restrições
- Nenhuma nova capability em `plugin/orca-plugin.json` (usa apenas `storage:own` existente).
- Nenhum dado enviado a servidores externos; `scripts/check-privacy.mjs` deve passar.
- Interior das salas, corredores (`#hallway`) e `#exit` mantêm suas cores originais.
- Falha temporária em `orca.storage.set` no worker mantém os nomes em memória e tenta regravar no próximo `scan()`.
