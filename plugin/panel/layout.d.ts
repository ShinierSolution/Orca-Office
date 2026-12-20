export interface LayoutRect { x: number; y: number; w: number; h: number }
export interface LayoutRoom extends LayoutRect {
  id: string; slot: number; columns?: number; tier?: number; anchor?: ['left' | 'right', 'top' | 'bottom'];
}
export interface LayoutDoor { roomId: string; side: 'north' | 'east' | 'south' | 'west'; x: number; y: number }
export interface LayoutLink extends LayoutRect { from: string; to: string; doors: LayoutDoor[] }
export interface CompanyLayout {
  version: 1;
  rooms: LayoutRoom[];
  corridors: LayoutLink[];
  doors: LayoutDoor[];
  exit: LayoutLink;
}
export interface LayoutInput { id: string; mesas: number; ordemDeAbertura: number }
declare const officeLayout: {
  plan(input: LayoutInput[], saved?: CompanyLayout, options?: { supportTables?: number; linkedProjectId?: string; ignoredRoomIds?: string[] }): CompanyLayout;
  dimensions(mesas: number): { w: number; h: number; tier: number; columns: number };
  overlap(a: LayoutRect, b: LayoutRect, margin?: number): boolean;
  tableUnits(desks: {id: string; roomId: string}[], agents: {deskId: string}[]): Map<string, number>;
  CHIEF: string; SUPPORT: string; TILE: number;
};
export default officeLayout;
