// Touch input for phones and tablets. Turns fingers into game actions and holds no game state.
export interface TouchActions {
  /** Finger movement on the range, in CSS pixels. */
  aim(dx: number, dy: number): void;
  /** Pinch: factor to multiply the magnification by. */
  pinch(factor: number): void;
  fire(): void;
  scope(): void;
  steady(held: boolean): void;
  reload(): void;
  review(): void;
  pause(): void;
  zoom(step: number): void;
  target(step: number): void;
  dial(elevation: number, windage: number): void;
  /** Change the wind call, mph, right positive. */
  call(step: number): void;
  /** Turn the parallax knob; positive is farther. */
  focus(steps: number): void;
}

const REPEAT_DELAY = 350, REPEAT_EVERY = 70, FAST_AFTER = 1400;

export class TouchControls {
  enabled = false;
  private fingers = new Map<number, { x: number; y: number }>();
  /** One per held button: two thumbs may hold two of them. */
  private timers = new Set<number>();
  private releaseSteady = () => {};

  constructor(private surface: HTMLElement, private root: HTMLElement, private actions: TouchActions, private onEnable: () => void) {
    // A laptop with a touch screen starts in desktop mode and changes over at the first touch.
    document.addEventListener('pointerdown', e => { if (e.pointerType === 'touch') this.enable(); }, { capture: true });
    if (matchMedia('(pointer: coarse)').matches) this.enable();
  }

  private enable() {
    if (this.enabled) return;
    this.enabled = true;
    document.body.classList.add('touch');
    this.bindSurface();
    this.bindButtons();
    this.onEnable();
  }

  private bindSurface() {
    this.surface.addEventListener('pointerdown', e => {
      if (e.pointerType !== 'touch') return;
      // Stops the browser from also sending mouse events, which would fire the rifle on a tap.
      e.preventDefault();
      this.surface.setPointerCapture(e.pointerId);
      this.fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    });
    this.surface.addEventListener('pointermove', e => {
      const last = this.fingers.get(e.pointerId);
      if (!last) return;
      const before = this.spread(), dx = e.clientX - last.x, dy = e.clientY - last.y;
      last.x = e.clientX; last.y = e.clientY;
      if (this.fingers.size === 1) this.actions.aim(dx, dy);
      else if (before > 20) this.actions.pinch(this.spread() / before);
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const)
      this.surface.addEventListener(type, e => this.fingers.delete((e as PointerEvent).pointerId));
  }

  private spread(): number {
    const [a, b] = this.fingers.values();
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  }

  private bindButtons() {
    const a = this.actions;
    this.press('#fire-button', () => a.fire());
    this.press('#touch-scope', () => a.scope());
    this.press('#touch-reload', () => a.reload());
    this.press('#touch-review', () => a.review());
    this.press('#touch-prev', () => a.target(-1));
    this.press('#touch-next', () => a.target(1));
    this.press('#touch-zoom-in', () => a.zoom(1), true);
    this.press('#touch-zoom-out', () => a.zoom(-1), true);
    this.press('#call-left', size => a.call(-size), true, [.5, 1]);
    this.press('#call-right', size => a.call(size), true, [.5, 1]);
    this.press('[data-dial="f-"]', size => a.focus(-size), true, [1, 3]);
    this.press('[data-dial="f+"]', size => a.focus(size), true, [1, 3]);
    for (const [name, e, w] of [['e+', 1, 0], ['e-', -1, 0], ['w+', 0, 1], ['w-', 0, -1]] as const)
      this.press(`[data-dial="${name}"]`, size => a.dial(e * size, w * size), true, [0.1, 1]);

    // Waits until the finger has gone, so that its click cannot land on the menu that appears.
    this.root.querySelector<HTMLElement>('#menu-button')!.addEventListener('pointerup', e => {
      if (e.pointerType === 'touch') setTimeout(() => a.pause(), 60);
    });

    const steady = this.root.querySelector<HTMLElement>('#touch-steady')!;
    this.releaseSteady = () => { steady.classList.remove('held'); a.steady(false); };
    steady.addEventListener('pointerdown', e => {
      e.preventDefault(); steady.setPointerCapture(e.pointerId); steady.classList.add('held'); a.steady(true);
    });
    for (const type of ['pointerup', 'pointercancel'] as const) steady.addEventListener(type, this.releaseSteady);
  }

  /**
   * Acts when the finger lands: browsers send no click for a second finger, and steadying
   * while firing needs two. Held buttons repeat, then switch from the small to the large step.
   */
  private press(selector: string, act: (size: number) => void, repeat = false, sizes: [number, number] = [1, 1]) {
    const button = this.root.querySelector<HTMLElement>(selector)!;
    let touchedAt = -Infinity, timer = 0;
    const wait = (next: () => void, ms: number) => { halt(); timer = window.setTimeout(next, ms); this.timers.add(timer); };
    const halt = () => { clearTimeout(timer); this.timers.delete(timer); };
    button.addEventListener('pointerdown', e => {
      if (e.pointerType !== 'touch') return;
      e.preventDefault();
      button.setPointerCapture(e.pointerId);
      const started = touchedAt = performance.now();
      act(sizes[0]);
      if (!repeat) return;
      const again = () => {
        act(performance.now() - started > FAST_AFTER ? sizes[1] : sizes[0]);
        wait(again, REPEAT_EVERY);
      };
      wait(again, REPEAT_DELAY);
    });
    const stop = () => { halt(); touchedAt = performance.now(); };
    for (const type of ['pointerup', 'pointercancel'] as const) button.addEventListener(type, stop);
    // The click that follows a touch has already been acted on.
    button.addEventListener('click', e => {
      if (performance.now() - touchedAt < 600) { e.stopImmediatePropagation(); e.preventDefault(); }
    }, { capture: true });
  }

  /** Lets go of everything, for example when the game pauses under a held finger. */
  release() {
    for (const timer of this.timers) clearTimeout(timer);
    this.timers.clear();
    this.fingers.clear();
    if (this.enabled) this.releaseSteady();
  }
}
