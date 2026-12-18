// R15 Agent Workforce Control Plane — 3-Mode Node Graph edge computation.
// Modes: 'topology' (static capability graph), 'live' (animated edges driven
// by the real-time event stream), 'replay' (same animation rule applied to a
// recorded event log in order). Edges only animate on correlated handoff.v1
// events — any other event type is inert for graph purposes.
'use strict';

const MODES = Object.freeze(['topology', 'live', 'replay']);

function isHandoffEvent(event) {
  return !!event && event.type === 'handoff.v1' && !!event.correlation_id
    && !!event.from_agent && !!event.to_agent;
}

// Static edges: one per registered agent capability pairing that is declared
// able to hand off work, independent of any live traffic.
function topologyEdges(registry) {
  const agentIds = Object.keys((registry && registry.agents) || {});
  const edges = [];
  for (let i = 0; i < agentIds.length; i++) {
    for (let j = 0; j < agentIds.length; j++) {
      if (i === j) continue;
      edges.push({ from: agentIds[i], to: agentIds[j], animated: false, mode: 'topology' });
    }
  }
  return edges;
}

// Live/replay: only handoff.v1 events produce an animated edge, and edges
// from unrelated event types (heartbeat, state.transition, log, etc.) are
// dropped rather than rendered, per the correlated-handoff contract.
function animatedEdgesFromEvents(events, mode) {
  const edges = [];
  for (const event of events) {
    if (!isHandoffEvent(event)) continue;
    edges.push({
      from: event.from_agent,
      to: event.to_agent,
      animated: true,
      correlation_id: event.correlation_id,
      seq: event.seq,
      mode,
    });
  }
  return edges;
}

function computeEdges(mode, ctx) {
  if (!MODES.includes(mode)) throw new Error('unknown_graph_mode');
  if (mode === 'topology') return topologyEdges(ctx && ctx.registry);
  // 'live' and 'replay' apply the identical animation rule; replay merely
  // walks a closed, ordered event log instead of a live tail.
  return animatedEdgesFromEvents((ctx && ctx.events) || [], mode);
}

module.exports = {
  MODES,
  isHandoffEvent,
  topologyEdges,
  animatedEdgesFromEvents,
  computeEdges,
};
