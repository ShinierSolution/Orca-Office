'use strict';

globalThis.officeAgentState = Object.freeze({
  next(previous, agent, now, observedAt) {
    if (agent.awaiting || agent.state === 'waiting' || agent.state === 'blocked') return { location: 'chief' };
    if (agent.state !== 'idle' && agent.state !== 'done') return { location: 'desk' };
    // Idle and done are one continuous rest period. Later snapshots can refine
    // its starting point backwards, but cannot undo an apartment transition.
    const report = Number.isFinite(agent.stateSince) ? agent.stateSince : observedAt;
    const at = Math.min(now, report, previous?.at ?? now);
    const sleeping = previous?.location === 'apartment' || now - at >= 180_000;
    return { location: sleeping ? 'apartment' : 'desk', at };
  },

  chiefSeat(index) {
    return index < 4
      ? { x: 56 + index * 53, y: 130, pose: 'wait' }
      : { x: 48 + ((index - 4) % 8) * 22, y: 164 + Math.floor((index - 4) / 8) * 32, pose: 'idle' };
  },
});
