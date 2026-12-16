import { createPlayerPanel } from './PlayerPanel.js';
import { VEHICLES, COLORS } from './vehicles.js';

const STORAGE_KEY = 'paintdrive:selection';

/* Descripciones de las características de cada coche (deben coincidir con los ids de VEHICLES) */
const CAR_DESCRIPTIONS = {
  sport:   'ÁGIL · GIRA MUY BIEN',
  formula: 'VELOZ · EL MÁS RÁPIDO',
  tractor: 'PESADO · EMPUJA A LOS DEMÁS',
};

const DEFAULTS = {
  mode: 1,
  p1: { vehicle: 'sport', color: COLORS[0].hex },
  p2: { vehicle: 'sport', color: COLORS[1].hex },
};

function sanitizePlayer(p, fallback) {
  return {
    vehicle: VEHICLES.some((v) => v.id === p?.vehicle) ? p.vehicle : fallback.vehicle,
    color: COLORS.some((c) => c.hex === p?.color) ? p.color : fallback.color,
  };
}

function loadSelection() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');
    if (saved) {
      return {
        mode: saved.mode === 2 ? 2 : 1,
        p1: sanitizePlayer(saved.p1, DEFAULTS.p1),
        p2: sanitizePlayer(saved.p2, DEFAULTS.p2),
      };
    }
  } catch { /* ignorar */ }
  return structuredClone(DEFAULTS);
}

function saveSelection(selection) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(selection)); } catch { /* ignorar */ }
}

/** Crea (si no existe) la etiqueta de características dentro del visor 3D del coche */
function ensureVehicleDesc(n) {
  const carView = document.querySelector(`.player-${n} .car-view`);
  if (!carView) return null;
  let desc = carView.querySelector('.vehicle-desc');
  if (!desc) {
    desc = document.createElement('div');
    desc.className = 'vehicle-desc';
    carView.appendChild(desc);
  }
  return desc;
}

/** Actualiza el texto de las características según el coche elegido */
function setVehicleDesc(n, vehicleId) {
  const desc = ensureVehicleDesc(n);
  if (!desc) return;
  desc.textContent = CAR_DESCRIPTIONS[vehicleId] ?? '';
  desc.style.display = CAR_DESCRIPTIONS[vehicleId] ? 'block' : 'none';
}

export function initMainMenu({ onStart }) {
  const selection = loadSelection();
  const mainMenu = document.querySelector('#main-menu') ?? document.querySelector('.menu');
  const playBtn = document.querySelector('#btn-play');
  const toast = document.querySelector('#toast');
  const modeRadios = [...document.querySelectorAll('input[name="players"]')];

  let toastTimer;
  function showToast(message, ms = 2800) {
    toast.textContent = message;
    toast.classList.add('is-visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('is-visible'), ms);
  }

  const getSelection = () => ({
    players: selection.mode,
    p1: { ...selection.p1 },
    p2: { ...selection.p2 },
  });

  /* Paneles de jugador */
  const panels = [1, 2].map((n) =>
    createPlayerPanel(document.querySelector(`.player-${n}`), {
      player: n,
      ringColor: n === 1 ? 0xff3b57 : 0x3d85ff,
      vehicleId: selection[`p${n}`].vehicle,
      color: selection[`p${n}`].color,
      onChange: ({ vehicleId, color }) => {
        selection[`p${n}`] = { vehicle: vehicleId, color };
        saveSelection(selection);
        setVehicleDesc(n, vehicleId); // ← Actualiza las características
      },
    }),
  );

  /* Etiquetas iniciales de características (al cargar la página) */
  [1, 2].forEach((n) => setVehicleDesc(n, selection[`p${n}`].vehicle));

  const p1Panel = panels[0];
  const p2Panel = panels[1];

  /* Modo de juego */
  function applyModeUI(n) {
    if (n === 1) {
      mainMenu?.classList.add('is-1p');
      p2Panel.stopAutoColor?.();
      p1Panel.startAutoColor?.();
    } else {
      mainMenu?.classList.remove('is-1p');
      p1Panel.stopAutoColor?.();
      p1Panel.setColor?.(selection.p1.color);
    }
  }

  modeRadios.forEach((radio) => {
    radio.checked = Number(radio.value) === selection.mode;
    radio.addEventListener('change', () => setMode(Number(radio.value)));
  });

  function setMode(n) {
    selection.mode = n;
    modeRadios.forEach((r) => (r.checked = Number(r.value) === n));
    saveSelection(selection);
    applyModeUI(n);
    showToast(`Modo seleccionado: ${n} jugador${n === 1 ? '' : 'es'}`, 1400);
  }

  applyModeUI(selection.mode);

  const start = () => onStart(getSelection());
  playBtn.addEventListener('click', start);

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target !== playBtn) start();
    else if (e.key === '1' || e.key === '2') setMode(Number(e.key));
  });

  return {
    showToast,
    getSelection,
    dispose: () => panels.forEach((p) => p.dispose()),
  };
}