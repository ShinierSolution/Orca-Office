# Shinier Office

Painel local do Orca que mostra projetos como salas, worktrees como mesas e agentes e bots como personagens. A demonstração offline abre em [plugin/panel/index.html](plugin/panel/index.html).

## Requisitos
- Orca >= 1.4.309 (Host API 1.10, `manifestVersion: 2`).
- `git` e a CLI `orca` no PATH. Para clonar o repositório privado, `gh auth login` ou chave SSH.

## Passo a passo
1. Crie uma pasta vazia, por exemplo `~/orca/shinier-office-instalador`.
2. No Orca, adicione essa pasta como projeto novo.
3. Abra um primeiro agente (Claude, Codex etc.) nesse projeto.
4. Dê a ele o **PROMPT MESTRE** de [docs/PROMPT-MESTRE.md](docs/PROMPT-MESTRE.md). Ele clona o repositório, valida, testa e, com sua confirmação, roda `orca plugin dev load plugin`.
5. O Orca pede consentimento com uma impressão digital. **A aprovação é sempre feita por você**, no seu terminal (`--approve` com a impressão digital mostrada). O agente nunca aprova.
6. Verifique: "Shinier Office" aparece na barra lateral do Orca e `orca plugin list` lista `shinier-office` ativo. Abra o painel e confira se seus projetos aparecem como salas.

## Permissões

| Permissão | Uso |
| --- | --- |
| `workspace:read` | Consultar projetos, worktrees e terminais. |
| `agent:read` | Consultar agentes e acompanhar mudanças de estado. |
| `workspace:write` | Focar o terminal ou abrir a worktree ao selecionar. |
| `storage:own` | Guardar posições, pedidos e descritores de chapéus e as prévias locais do Chefe. |

## Privacidade
Nada sai da sua máquina: o plugin não envia dados a servidores. As fotos do Chefe ficam só no armazenamento local do plugin (`storage:own`) e a geração é simulada.

## Limites conhecidos
- Projetos com apenas abas de arquivo, diff ou navegador podem ficar ausentes. A Host API expõe terminais e agentes para esta detecção.
- Hooks de ferramentas podem estar indisponíveis em SSH/WSL. O painel usa os estados que o Orca publicar.
- Skills não têm evento nativo de aplicação. O worker usa menções em prompts observáveis ou leitura de `SKILL.md`, e gera pedidos locais para arquivos que consegue associar sem ambiguidade ao catálogo instalado.
- Os chapéus são importados como JSON e aprovados no painel. A geração de imagens do Chefe é simulada.

## Atualizar
Na pasta clonada: `git pull`, depois `orca plugin validate plugin` e `orca plugin test plugin`. Para uma cópia estável com backup, use `scripts/aplicar.sh DIRETORIO_DEV DIRETORIO_ESTAVEL` (veja [docs/FLUXO-ESTAVEL-DEV.md](docs/FLUXO-ESTAVEL-DEV.md)). Se a versão pedir novas permissões, o Orca pedirá novo consentimento.

## Desinstalar / voltar
`scripts/voltar.sh DIRETORIO_ESTAVEL` restaura a cópia anterior guardada em `DIRETORIO_ESTAVEL.previous`. Para remover o plugin por completo, use a gestão de plugins do Orca (`orca plugin --help`) e apague a pasta clonada.

## Contribuir
Abra uma issue ou PR. Antes, rode `orca plugin validate plugin` e `orca plugin test plugin`. Não inclua imagens pessoais nem a marca Shinier em forks (veja `NOTICE.md`).

## Licença
MIT (`LICENSE`, © 2026 Shinier Soluções Empresariais Tecnológicas LTDA), com atribuições em [NOTICE.md](NOTICE.md). Marca e logotipos Shinier (`brand-assets/`, `plugin/panel/brand/`): todos os direitos reservados.

## Pastas e caminhos

```
Orca-Office/                 ← pasta-mãe (projeto no Orca)
  Orca-Office-Github/        ← este repositório (plugin, docs, scripts)
  referencias/               ← repositórios clonados só para leitura (Habblaud etc.; fora do Git)
```

Nenhum caminho absoluto fica no código do plugin. Os scripts de desenvolvimento resolvem as referências por `scripts/paths.mjs`: variável `ORCA_OFFICE_REFS`, depois `orca-office.config.json` (relativo à raiz do repositório), depois `../referencias`. Para conferir: `node scripts/paths.mjs`.

## Privacidade antes de publicar

O `.gitignore` deixa de fora tudo o que é do ambiente de quem desenvolve: capturas do painel real, diário de tarefas e diagnósticos (nomes de projetos, títulos de chats, ids), fotos, configuração local e estado do plugin. O plugin guarda posições, vínculo do Suporte e descritores do Chefe no `orca.storage` do próprio Orca, não neste repositório. Antes de cada commit rode:

```bash
node scripts/check-privacy.mjs
```

Ele falha se achar caminhos locais, e-mails, ids do Orca, imagens embutidas, segredos ou os nomes reais dos seus projetos (lidos com `orca project list`).
