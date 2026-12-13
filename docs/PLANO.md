# Shinier Office - plano (opção A: do zero, renderer do Habblaud portado)

Mapeamento: projeto com abas abertas -> sala | worktree -> mesa | agente -> personagem sentado (tela muda por ferramenta)
| terminal comum -> PC ligado sem personagem | bot -> personagem que anda entre mesas | skill -> chapéu.

Trilhas (arquivos disjuntos para não haver conflito):
- T3 Antigravity: plugin/orca-plugin.json, plugin/src/worker.ts, worker.test.ts (eventos -> OfficeSnapshot). Probe: abas de arquivo/diff/navegador aparecem na Host API?
- T4 Codex: plugin/panel/** (canvas, port do renderer MIT do Habblaud, modo mock sem Orca, marca Shinier).
- Orquestrador (Claude): contrato plugin/src/office-types.ts, revisão, integração, orca plugin check.

Atalhos: /superpowers:writing-plans · /superpowers:dispatching-parallel-agents · /superpowers:test-driven-development ·
/superpowers:verification-before-completion · /mattpocock-skills:grill-with-docs · /mattpocock-skills:code-review · skill orca-plugin-authoring
