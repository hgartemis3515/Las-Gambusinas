// RN 0.86 (Expo Go 57) trae InteractionManager. RN 0.88 lo quitó y el
// stack de navegación lo importa al arrancar; sin el reemplazo Expo Go cierra.
const ReactNative = require('react-native');

const native = ReactNative.InteractionManager;

function installFallback() {
  const handles = new Set();
  const tasks = [];
  let nextHandle = 1;
  let scheduled = false;

  function schedule() {
    if (scheduled || handles.size > 0 || tasks.length === 0) return;
    scheduled = true;
    const kick = typeof requestIdleCallback === 'function' ? requestIdleCallback : (fn) => setTimeout(fn, 1);
    kick(() => {
      scheduled = false;
      if (handles.size > 0) return;
      const batch = tasks.splice(0, tasks.length);
      for (const run of batch) run();
    }, { timeout: 32 });
  }

  function runAfterInteractions(task) {
    let cancelled = false;
    const api = {
      cancel() {
        cancelled = true;
      },
    };
    tasks.push(() => {
      if (!cancelled && typeof task === 'function') task();
    });
    schedule();
    return api;
  }

  const InteractionManager = {
    createInteractionHandle() {
      const handle = nextHandle++;
      handles.add(handle);
      return handle;
    },
    clearInteractionHandle(handle) {
      handles.delete(handle);
      schedule();
    },
    runAfterInteractions,
    addListener() {
      return { remove() {} };
    },
    setDeadline() {},
  };

  Object.defineProperty(ReactNative, 'InteractionManager', {
    configurable: true,
    enumerable: true,
    writable: true,
    value: InteractionManager,
  });

  return runAfterInteractions;
}

export function runAfterInteractions(task) {
  const manager = ReactNative.InteractionManager;
  if (manager?.runAfterInteractions) {
    return manager.runAfterInteractions(task);
  }
  return installFallback()(task);
}

if (!native?.runAfterInteractions) {
  installFallback();
}
