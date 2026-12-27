// The update panel of the Android app. In a browser there is no `LongRangeApp`, and no panel.
interface AppBridge { state(): string; check(): void; install(): void; installNow(): void; busy(value: boolean): void }
interface AppState { version: string; working: boolean; ready: string; /** Android allows an install without a tap, and this version has not failed. */ auto: boolean; message: string }
const app = (window as unknown as { LongRangeApp?: AppBridge }).LongRangeApp;

/** Tells the app whether a session is under way, so an update never ends it. */
export const sessionBusy = (value: boolean) => app?.busy(value);

/** @param idle the player is on the main menu with nothing begun, so closing the game for a moment costs nothing. */
export function showAppUpdates(after: Element, idle: () => boolean): void {
  if (!app) return;
  const box = document.createElement('details');
  box.id = 'app-update';
  box.innerHTML = `<summary></summary><p id="update-message"></p><button id="update-install">INSTALL NOW</button>
    <div class="setup-buttons"><button id="update-check">CHECK NOW</button></div>`;
  after.after(box);
  const notice = document.createElement('div'); notice.id = 'updating'; notice.setAttribute('role', 'status'); document.body.append(notice);
  let announced = false;
  const $ = <T extends HTMLElement>(id: string) => box.querySelector<T>('#' + id)!;
  const show = () => {
    const s = JSON.parse(app.state()) as AppState;
    box.querySelector('summary')!.textContent = s.ready ? `UPDATE READY · ${s.ready}` : `APP UPDATES · ${s.version}`;
    $('update-message').textContent = s.message || (s.ready ? 'Installs when you next open the game, or now.' : 'Checks by itself.');
    $('update-install').hidden = !s.ready;
    $<HTMLButtonElement>('update-check').disabled = s.working;
    if (s.ready) box.open = true;
    // Android closes the game to update it and does not reopen it, so the player is told first.
    if (s.ready && s.auto && !s.working && !announced && !document.hidden && idle()) {
      announced = true; notice.innerHTML = `<b>UPDATING TO ${s.ready}</b>The game closes now. Open it again in a few seconds.`;
      setTimeout(() => { if (idle() && !document.hidden) app.installNow(); else announced = false; show(); }, 3000);
    }
    notice.classList.toggle('hidden', !announced || !idle() || !s.auto && !s.working && s.message !== 'Installing…');
  };
  $('update-check').onclick = () => app.check();
  $('update-install').onclick = () => app.install();
  addEventListener('appupdate', show);
  document.addEventListener('visibilitychange', show);
  show();
}
