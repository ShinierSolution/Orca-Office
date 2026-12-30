import type { ProbeResult } from './debug-probe'
import type { OfficeBotIcon, OfficeFileList, OfficeProjectIcon, OfficeSnapshot } from './office-types'

declare module 'orca' {
  interface PluginRequests {
    'office.debug': { input: { clear?: boolean } | undefined; output: ProbeResult }
    'office.debug.enable': { input: { on: boolean }; output: { ok: boolean; enabled: boolean } }
    'office.fs.list': { input: { deskId: string; path?: string; showHidden?: boolean }; output: OfficeFileList }
    'office.file.open': { input: { deskId: string; path: string }; output: { ok: boolean; error?: string } }
    'office.supportLink': { input: { projectId: string }; output: { ok: boolean } }
    'office.projectIcon': { input: { projectId: string }; output: OfficeProjectIcon }
    'office.snapshot': { output: OfficeSnapshot }
    'office.focus': { input: { deskId?: string; agentId?: string; botId?: string }; output: { ok: boolean; chatFallback?: true } }
    'office.botIcon': { input: { botId: string }; output: OfficeBotIcon }
    'office.botOverride.set': {
      input: { botId: string; roomId: string | null }
      output: { ok: boolean; roomId?: string }
    }
    'office.agentName.set': {
      input: { agentId: string; identity?: string; name: string | null }
      output: { ok: boolean; key?: string; customName?: string }
    }
    'office.popout': {
      input: { maximize?: boolean; launch?: boolean } | undefined
      output: { ok: boolean; url?: string; launched?: boolean; error?: string }
    }
  }
  interface PluginPanelEvents {
    'office.state': OfficeSnapshot
  }
}
