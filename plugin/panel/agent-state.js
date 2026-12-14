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

  chiefOrder(previous, waiting) {
    const incoming = new Map();
    for (const { id, since } of waiting) {
      incoming.set(id, Math.min(incoming.get(id) ?? Infinity, since));
    }
    const order = previous.filter(id => incoming.delete(id));
    const fresh = [...incoming].sort(([a, at], [b, bt]) => at - bt || a.localeCompare(b));
    return order.concat(fresh.map(([id]) => id));
  },
});
