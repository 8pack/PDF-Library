class Install { prompt = $state.raw(null); done = $state(window.matchMedia('(display-mode: standalone)').matches); }
export const install = new Install();
