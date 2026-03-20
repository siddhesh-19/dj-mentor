/**
 * Live MIDI input: maps CCs/notes to deck state, normalizes 0–127 → 0–1.
 * CC numbers are guesses; set env vars to match your controller / Rekordbox MIDI map.
 */
const easymidi = require('easymidi');

const DEV = process.env.NODE_ENV === 'development';

function n7(v) {
  return Math.max(0, Math.min(1, Number(v) / 127));
}

function envInt(name, fallback) {
  const v = process.env[name];
  if (v === undefined || v === '') return fallback;
  const n = parseInt(v, 10);
  return Number.isFinite(n) ? n : fallback;
}

/** Default mapping — override with env: DJM_CROSSFADER_CC, DJM_TEMPO_A_CC, etc. */
const MAP = {
  crossfader: { cc: envInt('DJM_CROSSFADER_CC', 34), ch: envInt('DJM_CROSSFADER_CH', 0) },
  tempoA: { cc: envInt('DJM_TEMPO_A_CC', 16), ch: envInt('DJM_TEMPO_A_CH', 0) },
  tempoB: { cc: envInt('DJM_TEMPO_B_CC', 17), ch: envInt('DJM_TEMPO_B_CH', 0) },
  eqLowA: { cc: envInt('DJM_EQ_LOW_A_CC', 3), ch: envInt('DJM_EQ_LOW_A_CH', 0) },
  eqMidA: { cc: envInt('DJM_EQ_MID_A_CC', 4), ch: envInt('DJM_EQ_MID_A_CH', 0) },
  eqHiA: { cc: envInt('DJM_EQ_HI_A_CC', 5), ch: envInt('DJM_EQ_HI_A_CH', 0) },
  eqLowB: { cc: envInt('DJM_EQ_LOW_B_CC', 6), ch: envInt('DJM_EQ_LOW_B_CH', 0) },
  eqMidB: { cc: envInt('DJM_EQ_MID_B_CC', 7), ch: envInt('DJM_EQ_MID_B_CH', 0) },
  eqHiB: { cc: envInt('DJM_EQ_HI_B_CC', 8), ch: envInt('DJM_EQ_HI_B_CH', 0) },
  playA: { note: envInt('DJM_PLAY_A_NOTE', 36), ch: envInt('DJM_PLAY_A_CH', 0) },
  playB: { note: envInt('DJM_PLAY_B_NOTE', 37), ch: envInt('DJM_PLAY_B_CH', 0) },
};

function matchesCc(entry, msg) {
  return msg.controller === entry.cc && msg.channel === entry.ch;
}

function matchesNote(entry, msg) {
  return msg.note === entry.note && msg.channel === entry.ch;
}

function createInitialState() {
  return {
    t: Date.now(),
    crossfader: 0.5,
    deckA: {
      tempo: 0.5,
      playing: false,
      eqLow: 0.5,
      eqMid: 0.5,
      eqHi: 0.5,
    },
    deckB: {
      tempo: 0.5,
      playing: false,
      eqLow: 0.5,
      eqMid: 0.5,
      eqHi: 0.5,
    },
    midiClockTicks: 0,
    lastClockAt: null,
  };
}

function listDevices() {
  return {
    inputs: easymidi.getInputs(),
    outputs: easymidi.getOutputs(),
  };
}

class MidiInputHandler extends require('events').EventEmitter {
  constructor(portName) {
    super();
    this.portName = portName || process.env.MIDI_INPUT_NAME || '';
    this.input = null;
    this.state = createInitialState();
    this._clockInterval = null;
  }

  connect() {
    this.disconnect();
    const names = easymidi.getInputs();
    if (!names.length) {
      console.error('[MIDI] No input devices found. Connect controller or enable virtual MIDI.');
      return false;
    }
    const name = this.portName && names.includes(this.portName)
      ? this.portName
      : names[0];
    if (!this.portName) {
      console.log(`[MIDI] Using first input: "${name}" (set MIDI_INPUT_NAME to pick another)`);
    }
    try {
      this.input = new easymidi.Input(name);
      this.portName = name;
    } catch (e) {
      console.error('[MIDI] Failed to open input:', e.message);
      return false;
    }

    this.state = createInitialState();

    this.input.on('cc', (msg) => {
      if (DEV) {
        console.log('[MIDI] cc', {
          channel: msg.channel,
          controller: msg.controller,
          value: msg.value,
          norm: n7(msg.value),
        });
      }
      const v = n7(msg.value);
      if (matchesCc(MAP.crossfader, msg)) this.state.crossfader = v;
      else if (matchesCc(MAP.tempoA, msg)) this.state.deckA.tempo = v;
      else if (matchesCc(MAP.tempoB, msg)) this.state.deckB.tempo = v;
      else if (matchesCc(MAP.eqLowA, msg)) this.state.deckA.eqLow = v;
      else if (matchesCc(MAP.eqMidA, msg)) this.state.deckA.eqMid = v;
      else if (matchesCc(MAP.eqHiA, msg)) this.state.deckA.eqHi = v;
      else if (matchesCc(MAP.eqLowB, msg)) this.state.deckB.eqLow = v;
      else if (matchesCc(MAP.eqMidB, msg)) this.state.deckB.eqMid = v;
      else if (matchesCc(MAP.eqHiB, msg)) this.state.deckB.eqHi = v;

      this.state.t = Date.now();
      this.emit('state', { ...this.snapshot() });
    });

    this.input.on('noteon', (msg) => {
      if (DEV) {
        console.log('[MIDI] noteon', { channel: msg.channel, note: msg.note, velocity: msg.velocity });
      }
      if (matchesNote(MAP.playA, msg)) this.state.deckA.playing = true;
      if (matchesNote(MAP.playB, msg)) this.state.deckB.playing = true;
      this.state.t = Date.now();
      this.emit('state', { ...this.snapshot() });
    });

    this.input.on('noteoff', (msg) => {
      if (DEV) {
        console.log('[MIDI] noteoff', { channel: msg.channel, note: msg.note, velocity: msg.velocity });
      }
      if (matchesNote(MAP.playA, msg)) this.state.deckA.playing = false;
      if (matchesNote(MAP.playB, msg)) this.state.deckB.playing = false;
      this.state.t = Date.now();
      this.emit('state', { ...this.snapshot() });
    });

    this.input.on('clock', () => {
      this.state.midiClockTicks += 1;
      this.state.lastClockAt = Date.now();
    });

    this.input.on('start', () => {
      if (DEV) console.log('[MIDI] start');
    });
    this.input.on('stop', () => {
      if (DEV) console.log('[MIDI] stop');
    });

    this._watch = setInterval(() => {
      try {
        if (this.input && typeof this.input.isPortOpen === 'function' && !this.input.isPortOpen()) {
          console.warn('[MIDI] Input port closed — reconnecting');
          this.scheduleReconnect();
        }
      } catch (_) {}
    }, 2500);

    console.log(`[MIDI] Listening on "${name}"`);
    return true;
  }

  snapshot() {
    return {
      t: this.state.t,
      crossfader: this.state.crossfader,
      deckA: { ...this.state.deckA },
      deckB: { ...this.state.deckB },
      midiClockTicks: this.state.midiClockTicks,
      lastClockAt: this.state.lastClockAt,
    };
  }

  scheduleReconnect() {
    if (this._reconnectTimer) clearTimeout(this._reconnectTimer);
    this._reconnectTimer = setTimeout(() => {
      this._reconnectTimer = null;
      this.connect();
    }, 1500);
  }

  disconnect() {
    if (this._watch) {
      clearInterval(this._watch);
      this._watch = null;
    }
    if (this._reconnectTimer) {
      clearTimeout(this._reconnectTimer);
      this._reconnectTimer = null;
    }
    if (this.input) {
      try {
        this.input.close();
      } catch (_) {}
      this.input = null;
    }
  }
}

module.exports = {
  MidiInputHandler,
  listDevices,
  MAP,
  n7,
};
