// The update panel of the Android app. In a browser there is no `LongRangeApp`, and no panel.
interface AppBridge { state(): string; setKey(key: string): void; check(): void; install(): void; busy(value: boolean): void }
interface AppState { version: string; hasKey: boolean; working: boolean; ready: string; message: string }
const app = (window as unknown as { LongRangeApp?: AppBridge }).LongRangeApp;

/** Tells the app whether a session is under way, so an update never ends it. */
export const sessionBusy = (value: boolean) => app?.busy(value);

export function showAppUpdates(after: Element): void {
  if (!app) return;
  const box = document.createElement('details');
  box.id = 'app-update';
  box.innerHTML = `<summary></summary><p id="update-message"></p><button id="update-install">INSTALL NOW</button>
    <label id="update-key-row">Update key<input id="update-key" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Paste once"></label>
    <div class="setup-buttons"><button id="update-save">SAVE KEY</button><button id="update-check">CHECK NOW</button><button id="update-forget">CHANGE KEY</button></div>`;
  after.after(box);
  const $ = <T extends HTMLElement>(id: string) => box.querySelector<T>('#' + id)!;
  let changing = false;
  const show = () => {
    const s = JSON.parse(app.state()) as AppState, entering = !s.hasKey || changing;
    box.querySelector('summary')!.textContent = s.ready ? `UPDATE READY · ${s.ready}` : `APP UPDATES · ${s.version}`;
    $('update-message').textContent = s.message || (s.ready ? 'Installs when you leave the game, or now.' : s.hasKey ? 'Checks by itself.' : 'Paste the read-only GitHub key once. After that the app updates itself.');
    $('update-install').hidden = !s.ready;
    $('update-key-row').hidden = $('update-save').hidden = !entering;
    $('update-check').hidden = $('update-forget').hidden = entering;
    $<HTMLButtonElement>('update-check').disabled = s.working;
    if (s.ready) box.open = true;
  };
  $('update-save').onclick = () => { const input = $<HTMLInputElement>('update-key'); if (!input.value.trim()) return; app.setKey(input.value); input.value = ''; changing = false; show(); };
  $('update-check').onclick = () => app.check();
  $('update-forget').onclick = () => { changing = true; show(); };
  $('update-install').onclick = () => app.install();
  addEventListener('appupdate', show);
  show();
}
