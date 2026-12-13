# Fluxo da cópia estável e da cópia de desenvolvimento

A cópia de desenvolvimento fica em uma worktree separada. Se ambas as cópias forem carregadas simultaneamente, use identidades de plugin separadas. Prepare a revisão candidata com a identidade estável para a promoção.

`scripts/aplicar.sh plugin /caminho/estavel` prepara uma cópia da candidata, executa `orca plugin validate` e `orca plugin test` sobre esses arquivos e só publica a cópia se ambos passarem. A versão substituída fica em `/caminho/estavel.previous`. Use `scripts/voltar.sh /caminho/estavel` para trocar a versão atual pela anterior.

Os scripts operam em diretórios explícitos e não ativam o plugin. Se as permissões mudarem, conceda o novo consentimento manualmente na interface do Orca. O botão de promoção no painel fica para uma etapa futura.
