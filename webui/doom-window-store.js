import { createStore } from "/js/AlpineStore.js";
import { toastFrontendError } from "/components/notifications/notification-store.js";

const STORAGE_KEY = "doomPlayer.geometry";
const DEFAULT_WIDTH = 800;
const DEFAULT_HEIGHT = 600;
const MIN_WIDTH = 320;
const MIN_HEIGHT = 240;
const TITLE_BAR_HEIGHT = 36;
const OVERLAY_ID = "doom-player-overlay";

function defaultGeometry() {
  const x = Math.max(0, Math.round((window.innerWidth - DEFAULT_WIDTH) / 2));
  const y = Math.max(0, Math.round((window.innerHeight - DEFAULT_HEIGHT) / 2));
  return { x, y, width: DEFAULT_WIDTH, height: DEFAULT_HEIGHT };
}

function readGeometry() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultGeometry();
    const parsed = JSON.parse(raw);
    if (
      parsed &&
      typeof parsed.x === "number" &&
      typeof parsed.y === "number" &&
      typeof parsed.width === "number" &&
      typeof parsed.height === "number"
    ) {
      return parsed;
    }
    return defaultGeometry();
  } catch (_e) {
    return defaultGeometry();
  }
}

function writeGeometry(geo) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(geo));
  } catch (_e) {}
}

function injectOverlay() {
  if (document.getElementById(OVERLAY_ID)) return;

  const wrapper = document.createElement("div");
  wrapper.id = OVERLAY_ID;
  wrapper.innerHTML = `
    <template x-if="$store.doomPlayer.isOpen">
      <div
        @mousemove.window="$store.doomPlayer.onPointerMove($event)"
        @mouseup.window="$store.doomPlayer.onPointerEnd()"
        :style="'position:fixed;z-index:1500;display:flex;flex-direction:column;border-radius:8px;overflow:hidden;box-shadow:0 8px 32px rgba(0,0,0,0.5);border:1px solid rgba(255,255,255,0.1);background:#1a1a2e;'
          + 'left:' + $store.doomPlayer.geometry.x + 'px;'
          + 'top:' + $store.doomPlayer.geometry.y + 'px;'
          + 'width:' + $store.doomPlayer.geometry.width + 'px;'
          + 'height:' + $store.doomPlayer.geometry.height + 'px;'"
      >
        <div
          @mousedown="$store.doomPlayer.onDragStart($event)"
          style="display:flex;align-items:center;justify-content:space-between;height:36px;padding:0 8px;background:#16213e;cursor:grab;user-select:none;flex-shrink:0;"
          :style="$store.doomPlayer._drag.active ? 'cursor:grabbing' : ''"
        >
          <span style="color:#e94560;font-weight:600;font-size:13px;display:flex;align-items:center;gap:6px;">
            <span class="material-symbols-outlined" style="font-size:18px;">sports_esports</span>
            DOOM Player
          </span>
          <div style="display:flex;gap:2px;">
            <button @click.stop="$store.doomPlayer.reload()" title="Reload" style="background:none;border:none;color:#a0a0b0;cursor:pointer;padding:4px;border-radius:4px;display:flex;align-items:center;">
              <span class="material-symbols-outlined" style="font-size:18px;">refresh</span>
            </button>
            <button @click.stop="$store.doomPlayer.resetGeometry()" title="Reset size" style="background:none;border:none;color:#a0a0b0;cursor:pointer;padding:4px;border-radius:4px;display:flex;align-items:center;">
              <span class="material-symbols-outlined" style="font-size:18px;">fit_screen</span>
            </button>
            <button @click.stop="$store.doomPlayer.close()" title="Close" style="background:none;border:none;color:#a0a0b0;cursor:pointer;padding:4px;border-radius:4px;display:flex;align-items:center;">
              <span class="material-symbols-outlined" style="font-size:18px;">close</span>
            </button>
          </div>
        </div>
        <div style="flex:1;position:relative;min-height:0;">
          <iframe
            :src="$store.doomPlayer.iframeSrc"
            :style="'width:100%;height:100%;border:none;'
              + (($store.doomPlayer._drag.active || $store.doomPlayer._resize.active) ? 'pointer-events:none;' : '')"
            allow="autoplay; gamepad"
          ></iframe>
          <template x-if="$store.doomPlayer.isLoading">
            <div style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;background:rgba(26,26,46,0.9);color:#e94560;font-size:14px;gap:12px;">
              <span class="material-symbols-outlined" style="font-size:36px;animation:doom-spin 1s linear infinite;">progress_activity</span>
              <span>Loading DOOM...</span>
            </div>
          </template>
        </div>
        <div
          @mousedown.stop="$store.doomPlayer.onResizeStart($event)"
          style="position:absolute;bottom:0;right:0;width:20px;height:20px;cursor:nwse-resize;display:flex;align-items:center;justify-content:center;"
        >
          <svg width="10" height="10" viewBox="0 0 10 10" style="opacity:0.4;"><path d="M9 1L1 9M9 5L5 9M9 9L9 9" stroke="#888" stroke-width="1.5" stroke-linecap="round"/></svg>
        </div>
      </div>
    </template>
    <style>
      @keyframes doom-spin {
        from { transform: rotate(0deg); }
        to { transform: rotate(360deg); }
      }
    </style>
  `;

  document.body.appendChild(wrapper);
  if (globalThis.Alpine) {
    globalThis.Alpine.initTree(wrapper);
  }
}

const model = {
  isOpen: false,
  isLoading: false,
  geometry: defaultGeometry(),
  iframeKey: 0,
  _drag: { active: false, startX: 0, startY: 0, startGeo: null },
  _resize: { active: false, startX: 0, startY: 0, startGeo: null },

  init() {
    this.geometry = readGeometry();
    this.geometry.x = Math.min(this.geometry.x, Math.max(0, window.innerWidth - 100));
    this.geometry.y = Math.min(this.geometry.y, Math.max(0, window.innerHeight - TITLE_BAR_HEIGHT));

    this._messageHandler = (e) => {
      if (e.data?.type === "doom-ready") {
        this.isLoading = false;
      } else if (e.data?.type === "doom-error") {
        this.isLoading = false;
        toastFrontendError(e.data.message || "DOOM failed to load", "DOOM Player");
      }
    };
    window.addEventListener("message", this._messageHandler);

    injectOverlay();
  },

  destroy() {
    if (this._messageHandler) {
      window.removeEventListener("message", this._messageHandler);
      this._messageHandler = null;
    }
  },

  get iframeSrc() {
    return `/usr/plugins/doom_player/webui/doom-frame.html?k=${this.iframeKey}`;
  },

  open() {
    this.isOpen = true;
    this.isLoading = true;
  },

  async launch() {
    this.open();
    while (typeof closeModal === "function" && document.querySelector(".modal.show")) {
      await closeModal();
    }
  },

  close() {
    this.isOpen = false;
  },

  toggle() {
    if (this.isOpen) this.close();
    else this.open();
  },

  reload() {
    this.iframeKey++;
    this.isLoading = true;
  },

  resetGeometry() {
    this.geometry = defaultGeometry();
    this._persist();
  },

  onDragStart(e) {
    if (e.button !== 0) return;
    e.preventDefault();
    this._drag = { active: true, startX: e.clientX, startY: e.clientY, startGeo: { ...this.geometry } };
  },

  onResizeStart(e) {
    if (e.button !== 0) return;
    e.preventDefault();
    this._resize = { active: true, startX: e.clientX, startY: e.clientY, startGeo: { ...this.geometry } };
  },

  onPointerMove(e) {
    if (this._drag.active) {
      const dx = e.clientX - this._drag.startX;
      const dy = e.clientY - this._drag.startY;
      this.geometry = {
        ...this.geometry,
        x: Math.max(0, Math.min(window.innerWidth - 100, this._drag.startGeo.x + dx)),
        y: Math.max(0, Math.min(window.innerHeight - TITLE_BAR_HEIGHT, this._drag.startGeo.y + dy)),
      };
    } else if (this._resize.active) {
      const dx = e.clientX - this._resize.startX;
      const dy = e.clientY - this._resize.startY;
      this.geometry = {
        ...this.geometry,
        width: Math.max(MIN_WIDTH, this._resize.startGeo.width + dx),
        height: Math.max(MIN_HEIGHT, this._resize.startGeo.height + dy),
      };
    }
  },

  onPointerEnd() {
    if (this._drag.active || this._resize.active) {
      this._drag = { active: false, startX: 0, startY: 0, startGeo: null };
      this._resize = { active: false, startX: 0, startY: 0, startGeo: null };
      this._persist();
    }
  },

  _persist() {
    writeGeometry(this.geometry);
  },
};

export const store = createStore("doomPlayer", model);
