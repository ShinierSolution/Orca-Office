# Publicar no GitHub (comandos para VOCÊ aprovar e rodar)

Estado verificado em 2026-12-13: o repositório é `ShinierSolution/Orca-Office` (privado, branch `main`, sem licença no GitHub). Ele já está clonado em `Orca-Office/Orca-Office-Github`; o conteúdo do projeto foi copiado para lá e ainda não foi commitado.

## Pacote medido
~8,2 MB sem `.git` (plugin 4,2 MB; docs/screens 3,5 MB; docs/tasks 258 KB; brand-assets 92 KB). Maior arquivo: docs/screens/T18a-galeria.png (373 KB). Nada acima de 500 KB. Tamanho aceitável.

## Não deve ir
- `refs/` (repositórios clonados de referência) e `node_modules/`: já no `.gitignore`. Note que `habblaud-ref` está fora da pasta do projeto.
- `docs/tasks/*.progress` e tmp: no `.gitignore`.
- Imagens pessoais/fotos do Chefe: não estão no repo (ficam no storage do Orca). Revise `docs/screens/*.png` (3,5 MB) antes: se alguma mostrar projetos, nomes ou fotos pessoais, remova ou mova. Suposição: são capturas do painel.
- `brand-assets/` e `plugin/panel/brand/`: podem ir num repositório PRIVADO; se um dia o repo ficar público, lembre que são "todos os direitos reservados".

## Comandos
Confira antes: `git status --short` e `git add -n .`

```bash
cd Orca-Office/Orca-Office-Github   # pasta do clone
git add .
git status --short   # revise a lista
git commit -m "Shinier Office: primeira versão"
# O repositório já existe e já está clonado aqui; não há 'gh repo create'. Basta revisar, commit e push.
git push -u origin main
```

Depois: `gh repo view ShinierSolution/Orca-Office --json visibility,licenseInfo` (deve ser PRIVATE e MIT).
