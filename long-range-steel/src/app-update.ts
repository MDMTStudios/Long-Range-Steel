// The update panel of the Android app. In a browser there is no `LongRangeApp`, and no panel.
interface AppBridge { state(): string; check(): void; install(): void; busy(value: boolean): void }
interface AppState { version: string; working: boolean; ready: string; message: string }
const app = (window as unknown as { LongRangeApp?: AppBridge }).LongRangeApp;

/** Tells the app whether a session is under way, so an update never ends it. */
export const sessionBusy = (value: boolean) => app?.busy(value);

export function showAppUpdates(after: Element): void {
  if (!app) return;
  const box = document.createElement('details');
  box.id = 'app-update';
  box.innerHTML = `<summary></summary><p id="update-message"></p><button id="update-install">INSTALL NOW</button>
    <div class="setup-buttons"><button id="update-check">CHECK NOW</button></div>`;
  after.after(box);
  const $ = <T extends HTMLElement>(id: string) => box.querySelector<T>('#' + id)!;
  const show = () => {
    const s = JSON.parse(app.state()) as AppState;
    box.querySelector('summary')!.textContent = s.ready ? `UPDATE READY · ${s.ready}` : `APP UPDATES · ${s.version}`;
    $('update-message').textContent = s.message || (s.ready ? 'Installs when you leave the game, or now.' : 'Checks by itself.');
    $('update-install').hidden = !s.ready;
    $<HTMLButtonElement>('update-check').disabled = s.working;
    if (s.ready) box.open = true;
  };
  $('update-check').onclick = () => app.check();
  $('update-install').onclick = () => app.install();
  addEventListener('appupdate', show);
  show();
}
