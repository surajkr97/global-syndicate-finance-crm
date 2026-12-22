// Mirrors the server: Approved and the Next button both go to the next active open stage by position.
function closingStage(stages, type) {
  const all = stages.filter((s) => s.stage_type === type);
  return all.find((s) => s.is_active !== false) || all[0] || null;
}

export function nextStepFor(stages, stageId) {
  const current = stages.find((s) => s.id === stageId);
  if (!current || current.stage_type !== 'open') return null;
  if (current.decision === 'approve_reject') return { kind: 'decision' };
  const next = stages
    .filter((s) => s.is_active !== false && s.stage_type === 'open' && s.position > current.position)
    .sort((a, b) => a.position - b.position)[0];
  if (next) return { kind: 'next', stage: next };
  const won = closingStage(stages, 'won');
  const lost = closingStage(stages, 'lost');
  return won && lost ? { kind: 'close', won, lost } : null;
}
