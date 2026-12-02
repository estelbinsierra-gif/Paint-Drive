/**
 * AudioManager — todo el sonido de Paint Drive (Web Audio API).
 * Los archivos están en src/assets/audio/ (se usan los .mp3).
 *
 *   audio.play('crash_car', { vol: 0.8, rate: 1, cooldown: 0.2 })
 *   audio.music('music_menu')  /  audio.music(null)
 *   audio.engineStart() / audio.engine(speed01) / audio.engineStop()
 *   audio.pauseGame() / audio.resumeGame() / audio.stopGame()
 *   Tecla M = silenciar (se recuerda en localStorage)
 *
 * El navegador no deja sonar nada hasta el primer clic/tecla: hasta entonces
 * las peticiones se guardan y la música empieza sola en cuanto el jugador interactúa.
 */
const FILES = import.meta.glob('../assets/audio/*.mp3', { query: '?url', import: 'default', eager: true });
const urlOf = (name) => FILES[`../assets/audio/${name}.mp3`];

const VOL = { master: 0.8, music: 0.35, sfx: 0.9, engine: 0.3 };
const KEY_MUTE = 'paintdrive.muted';

class AudioManager {
  constructor() {
    this.ctx = null;
    this.buffers = new Map();   // name -> AudioBuffer | Promise
    this.last = new Map();      // name -> última vez que sonó (cooldown)
    this.muted = false;
    try { this.muted = localStorage.getItem(KEY_MUTE) === '1'; } catch { /* sin storage */ }
    this.wantMusic = null;      // música pedida
    this.curMusic = null;       // { name, src, gain }
    this.eng = null;            // { src, gain }
    this.wantEngine = false;
    this.paused = false;

    const unlock = () => this._unlock();
    window.addEventListener('pointerdown', unlock, true);
    window.addEventListener('keydown', unlock, true);
    window.addEventListener('keydown', (e) => {
      if (e.code === 'KeyM' && !e.repeat && !e.ctrlKey && !e.metaKey) this.toggleMute();
    });
    document.addEventListener('visibilitychange', () => {
      if (!this.ctx) return;
      if (document.hidden) this.ctx.suspend();
      else if (!this.paused) this.ctx.resume();
    });

    // Sonidos de interfaz automáticos (menú y modales): no hay que tocar MainMenu.js
    const isUi = (el) => el?.closest?.('button, .btn, [role="button"], label, .vehicle-card, .color-swatch, .mode-option');
    document.addEventListener('click', (e) => {
      const el = isUi(e.target);
      if (el) this.play('ui_click', { vol: 0.6, cooldown: 0.05 });
    }, true);
    document.addEventListener('pointerover', (e) => {
      const el = isUi(e.target);
      if (el && !el.contains(e.relatedTarget)) this.play('ui_hover', { vol: 0.35, cooldown: 0.06 });
    }, true);
  }

  /* ---------- infraestructura ---------- */
  _unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : VOL.master;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended' && !this.paused) this.ctx.resume();
    if (this.wantMusic && !this.curMusic) this.music(this.wantMusic);
    if (this.wantEngine && !this.eng) this.engineStart();
  }

  _load(name) {
    if (this.buffers.has(name)) return this.buffers.get(name);
    const url = urlOf(name);
    if (!url || !this.ctx) return Promise.resolve(null);
    const p = fetch(url)
      .then((r) => r.arrayBuffer())
      .then((ab) => new Promise((res, rej) => this.ctx.decodeAudioData(ab, res, rej)))
      .then((buf) => { this.buffers.set(name, buf); return buf; })
      .catch((err) => { console.warn(`[Paint Drive] Sonido "${name}" no disponible`, err); return null; });
    this.buffers.set(name, p);
    return p;
  }

  /* ---------- efectos ---------- */
  play(name, { vol = 1, rate = 1, cooldown = 0 } = {}) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    if (cooldown && now - (this.last.get(name) ?? -9) < cooldown) return;
    this.last.set(name, now);
    Promise.resolve(this._load(name)).then((buf) => {
      if (!buf || !this.ctx) return;
      const src = this.ctx.createBufferSource();
      const g = this.ctx.createGain();
      src.buffer = buf;
      src.playbackRate.value = rate;
      g.gain.value = vol * VOL.sfx;
      src.connect(g).connect(this.master);
      src.start();
    });
  }

  /* ---------- música ---------- */
  music(name) {
    this.wantMusic = name;
    if (!this.ctx) return;
    if (this.curMusic?.name === name) return;
    this._stopMusic();
    if (!name) return;
    const token = {};
    this.curMusic = { name, token };
    Promise.resolve(this._load(name)).then((buf) => {
      if (!buf || this.curMusic?.token !== token) return;
      const src = this.ctx.createBufferSource();
      const g = this.ctx.createGain();
      src.buffer = buf;
      src.loop = true;
      g.gain.setValueAtTime(0, this.ctx.currentTime);
      g.gain.linearRampToValueAtTime(VOL.music, this.ctx.currentTime + 1.0);
      src.connect(g).connect(this.master);
      src.start();
      Object.assign(this.curMusic, { src, gain: g });
    });
  }

  _stopMusic() {
    const m = this.curMusic;
    this.curMusic = null;
    if (!m?.src) return;
    const t = this.ctx.currentTime;
    m.gain.gain.cancelScheduledValues(t);
    m.gain.gain.setValueAtTime(m.gain.gain.value, t);
    m.gain.gain.linearRampToValueAtTime(0, t + 0.4);
    m.src.stop(t + 0.45);
  }

  /* ---------- motor (un único bucle; el tono sube con la velocidad) ---------- */
  engineStart() {
    this.wantEngine = true;
    if (!this.ctx || this.eng) return;
    const token = {};
    this.eng = { token };
    Promise.resolve(this._load('engine_loop')).then((buf) => {
      if (!buf || this.eng?.token !== token) return;
      const src = this.ctx.createBufferSource();
      const g = this.ctx.createGain();
      src.buffer = buf;
      src.loop = true;
      g.gain.value = 0;
      src.connect(g).connect(this.master);
      src.start();
      Object.assign(this.eng, { src, gain: g });
    });
  }

  /** speed01: 0 (parado) … 1 (velocidad máxima). Si hay 2 coches, pasa la mayor. */
  engine(speed01) {
    const e = this.eng;
    if (!e?.src) return;
    const s = Math.max(0, Math.min(1.5, speed01));
    const t = this.ctx.currentTime;
    e.src.playbackRate.setTargetAtTime(0.65 + s * 1.1, t, 0.08);
    e.gain.gain.setTargetAtTime(0.35 * VOL.engine + s * 0.65 * VOL.engine, t, 0.08);
  }

  engineStop() {
    this.wantEngine = false;
    const e = this.eng;
    this.eng = null;
    if (!e?.src) return;
    const t = this.ctx.currentTime;
    e.gain.gain.setTargetAtTime(0, t, 0.05);
    e.src.stop(t + 0.3);
  }

  /* ---------- pausa / salida ---------- */
  pauseGame() { this.paused = true; this.ctx?.suspend(); }
  resumeGame() { this.paused = false; this.ctx?.resume(); }
  stopGame() { this.paused = false; this.engineStop(); this.music(null); this.ctx?.resume(); }

  /* ---------- silencio (tecla M) ---------- */
  toggleMute() {
    this.muted = !this.muted;
    try { localStorage.setItem(KEY_MUTE, this.muted ? '1' : '0'); } catch { /* sin storage */ }
    if (this.master) this.master.gain.setTargetAtTime(this.muted ? 0 : VOL.master, this.ctx.currentTime, 0.03);
  }
}

export const audio = new AudioManager();
