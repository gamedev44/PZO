const DEFAULT_MAX = 12;

function cloneState(state) {
  if (typeof structuredClone === 'function') return structuredClone(state);
  return JSON.parse(JSON.stringify(state));
}

export function createEditorHistory({ max = DEFAULT_MAX } = {}) {
  const timeline = [];
  let index = -1;

  function status() {
    const cur = timeline[index];
    const prev = index > 0 ? timeline[index - 1] : null;
    return {
      canUndo: index > 0,
      canRedo: index < timeline.length - 1,
      current: cur?.label ?? '',
      undoLabel: prev?.label ?? '',
      redoLabel: index < timeline.length - 1 ? timeline[index + 1]?.label ?? '' : '',
    };
  }

  function currentState() {
    return timeline[index]?.state ?? null;
  }

  function seed(state, label = 'Editor opened') {
    timeline.length = 0;
    timeline.push({ label, state: cloneState(state) });
    index = 0;
    return status();
  }

  function commit(state, label) {
    const snap = cloneState(state);
    const prev = currentState();
    if (prev && JSON.stringify(prev) === JSON.stringify(snap)) return status();
    timeline.splice(index + 1);
    timeline.push({ label, state: snap });
    while (timeline.length > max) {
      timeline.shift();
      index -= 1;
    }
    if (index < 0) index = 0;
    index = timeline.length - 1;
    return status();
  }

  function undo() {
    if (index <= 0) return null;
    index -= 1;
    return { ...timeline[index], state: cloneState(timeline[index].state) };
  }

  function redo() {
    if (index >= timeline.length - 1) return null;
    index += 1;
    return { ...timeline[index], state: cloneState(timeline[index].state) };
  }

  return { seed, commit, undo, redo, status, currentState };
}