import type { ProbeResult } from './debug-probe'
import type { OfficeFileList, OfficeProjectIcon, OfficeSnapshot } from './office-types'

declare module 'orca' {
  interface PluginRequests {
    'office.debug': { input: { clear?: boolean } | undefined; output: ProbeResult }
    'office.debug.enable': { input: { on: boolean }; output: { ok: boolean; enabled: boolean } }
    'office.fs.list': { input: { deskId: string; path?: string; showHidden?: boolean }; output: OfficeFileList }
    'office.file.open': { input: { deskId: string; path: string }; output: { ok: boolean; error?: string } }
    'office.supportLink': { input: { projectId: string }; output: { ok: boolean } }
    'office.projectIcon': { input: { projectId: string }; output: OfficeProjectIcon }
    'office.snapshot': { output: OfficeSnapshot }
    'office.focus': { input: { deskId?: string; agentId?: string }; output: { ok: boolean; chatFallback?: true } }
  }
  interface PluginPanelEvents {
    'office.state': OfficeSnapshot
  }
}
