# PROMPT MESTRE: instalar o Shinier Office

Cole o texto abaixo no primeiro agente (Claude, Codex etc.) aberto numa pasta vazia no Orca. Troque `URL_DO_REPOSITORIO` pela URL real (o repositório privado exige que você esteja logado no `gh`/git).

```text
Você vai instalar o plugin "Shinier Office" do Orca. Regras obrigatórias:
- Trabalhe SOMENTE dentro da pasta atual. Não altere, crie ou apague nada fora dela.
- Não envie dados a lugar nenhum. Só use rede para clonar o repositório abaixo.
- Não rode `orca plugin ... --approve` nem nada que conceda permissões. A aprovação é feita só por mim, o usuário.
- Antes de qualquer comando que mude estado fora desta pasta, pare e peça minha confirmação.

Passos:
1. Rode `orca --version` e confirme Orca >= 1.4.309 (Host API 1.10). Se for menor, pare e me avise.
2. Rode `git clone URL_DO_REPOSITORIO shinier-office` nesta pasta e entre em `shinier-office`.
3. Rode `orca plugin validate plugin` e mostre o resultado. Se falhar, pare e relate.
4. Rode `orca plugin test plugin` e mostre o resultado.
5. Mostre a tabela de permissões do README (`workspace:read`, `agent:read`, `workspace:write`, `storage:own`) e pergunte se aceito.
6. Só depois do meu "sim" explícito, rode: `orca plugin dev load plugin`.
7. O Orca vai mostrar uma solicitação de consentimento com uma impressão digital. NÃO aprove. Copie a impressão digital, me diga para revisar e, se eu quiser, eu mesmo rodo o comando de aprovação no meu terminal.
8. Quando eu disser que aprovei, me diga para procurar "Shinier Office" na barra lateral do Orca e relate o que `orca plugin list` mostrar.
```
