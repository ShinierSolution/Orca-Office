import type { Awaiting } from './awaiting'
import type { CompanyLayout } from '../panel/layout.js'

// Contrato worker -> painel. Fonte única da verdade. Mudou aqui? Avise o orquestrador.
export type AgentState = 'working' | 'waiting' | 'blocked' | 'done' | 'idle';
export type ScreenMode = 'off' | 'terminal' | 'browser' | 'sheet' | 'docs' | 'code';
export type Hat = 'none' | string; // id do chapéu = nome da skill normalizado; painel mapeia para sprite

export interface AgentRecentEvent {
  id: string;
  ts: number;
  kind: 'prompt' | 'tool' | 'state' | 'error' | 'awaiting';
  text: string;
  level?: 'info' | 'warning' | 'error' | 'success';
}

export interface AgentTelemetry {
  currentTask?: string;
  toolCount: number;
  errorCount: number;
  lastError?: { tool?: string; message?: string; ts: number };
  lastEventAt?: number;
  recent: AgentRecentEvent[];
}

export interface OfficeAgent {
  telemetry?: AgentTelemetry;
  id: string;            // terminalId (ou sessionId)
  kind?: 'chat' | 'terminal';
  identity?: string;     // id estável da sessão quando está disponível
  deskId: string;        // = OfficeDesk.id (workspaceId)
  provider: string;      // 'claude' | 'codex' | 'antigravity' | ...
  title?: string;
  customName?: string;
  state: AgentState;
  stateSince?: number;   // epoch ms da transição reportada pelo Orca
  skillHash?: string;    // SHA-256 do conteúdo observado de SKILL.md
  screenAt?: number;     // epoch ms da última atividade exibida na tela
  screen: ScreenMode;    // derivado de agent.tool.* (web -> browser, planilha -> sheet...)
  tool?: string;         // última ferramenta, para tooltip
  hat: Hat;              // skill aplicada (heurística: prompt $skill//skill, leitura de SKILL.md)
  skills: string[];
  awaiting?: Awaiting;
  helpers?: AgentHelpers; // T16b: subagentes (estagiários) e comandos em segundo plano (corujas) ativos
}
// reliable:false = provedor sem o sinal (Codex, Antigravity...) ou leitura indisponível: o painel não desenha bonecos.
export interface AgentHelpers {
  subagents: { id: string; description: string }[];
  monitors: { id: string; description: string }[];
  reliable: boolean;
}
export interface OfficeDesk {
  id: string;            // workspaceId (worktree)
  roomId: string;        // = OfficeRoom.id
  name: string;
  branch?: string;
  terminalCount: number; // terminais comuns (sem agente) abertos: PC ligado mesmo sem personagem
  hasOpenTabs: boolean;
  main?: true;
  tabCount?: number;     // estimativa quando a Host API só expõe panes
}
export interface OfficeRoom {
  projectId?: string;  // original project identity when the room is linked to Suporte
  id: string;            // projectId
  name: string;
  slot?: number;        // posição persistida (-1, +1, -2, +2, ...; 0 é do Chefe)
  open: boolean;         // true se alguma worktree do projeto tem aba aberta (agente OU não)
}
export interface OfficeBot {
  id: string; name: string;
  state: 'idle' | 'working' | 'asking';
  targetDeskId?: string; // janela/mesa para onde o bot caminha
  roomId?: string; // sala do robô: id de OfficeRoom, '@chief' ou '@support'
  roomOverride?: boolean; // true quando a sala veio de escolha manual do usuário
  workspaceId?: string; // workspace da pasta do bot, usado para abrir o chat
  avatar?: string; // referência textual do Orca (ex.: 'mascot:K2'); a imagem vem por office.botIcon
  paused?: boolean;
}
export type OfficeBotIcon = (
  | { src: string }
  | { kind: 'lucide'; name: string; color?: string }
  | { kind: 'emoji'; emoji: string }
  | { kind: 'mascot'; code: string }
  | { none: true }
) & { avatar?: string };
export type OfficeProjectIcon = ({ src: string } | { kind: 'lucide'; name: string } | { none: true }) & { displayName?: string; badgeColor?: string };
export interface OfficeApartment {
  projectId: string;
  rooms: { deskId: string; beds: (string | null)[] }[];
}
export interface OfficeFileList {
  entries: { name: string; kind: 'dir' | 'file'; size?: number }[];
  total?: number;
  truncated?: boolean;
  unavailable?: boolean;
  error?: string;
}
export interface OfficeSnapshot {
  rev: number; at: number;
  focusedDeskId?: string;
  layout?: CompanyLayout;
  linkedProject?: { id: string; name: string };
  unavailable?: ('skills' | 'bots' | 'archives')[];
  warning?: string;     // snapshot vazio por falha ou reduzido por tamanho
  rooms: OfficeRoom[]; desks: OfficeDesk[]; agents: OfficeAgent[]; bots: OfficeBot[];
}
// Mensagens: worker -> painel 'office.state' (OfficeSnapshot); painel -> worker request 'office.snapshot';
// painel -> worker 'office.focus' { deskId?: string; agentId?: string } (clique no personagem).
