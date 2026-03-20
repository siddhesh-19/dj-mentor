const easymidi = require('easymidi');
const { MAP } = require('./midiInput');

/**
 * Sends CC to a MIDI output (same CC map as input — point at virtual port or controller if mapped).
 */
class MidiOutput {
  constructor(portName) {
    this.portName = portName || process.env.MIDI_OUTPUT_NAME || '';
    this.output = null;
  }

  connect() {
    this.disconnect();
    const names = easymidi.getOutputs();
    if (!names.length) {
      console.warn('[MIDI] No output devices — assist mode will log only');
      return false;
    }
    const name = this.portName && names.includes(this.portName)
      ? this.portName
      : names[0];
    if (!this.portName) {
      console.log(`[MIDI] Using first output: "${name}" (set MIDI_OUTPUT_NAME)`);
    }
    try {
      this.output = new easymidi.Output(name);
      this.portName = name;
      console.log(`[MIDI] Output ready: "${name}"`);
      return true;
    } catch (e) {
      console.error('[MIDI] Output open failed:', e.message);
      return false;
    }
  }

  disconnect() {
    if (this.output) {
      try {
        this.output.close();
      } catch (_) {}
      this.output = null;
    }
  }

  _sendCc(ch, cc, value01) {
    const v = Math.round(Math.max(0, Math.min(1, value01)) * 127);
    if (!this.output) {
      console.log('[MIDI][assist] (no output) would send CC', { channel: ch, cc, value: v });
      return;
    }
    this.output.send('cc', {
      controller: cc,
      value: v,
      channel: ch,
    });
  }

  /** 0 = full A, 1 = full B (matches normalized crossfader from input) */
  setCrossfader(value01) {
    this._sendCc(MAP.crossfader.ch, MAP.crossfader.cc, value01);
  }

  setEqLowA(value01) {
    this._sendCc(MAP.eqLowA.ch, MAP.eqLowA.cc, value01);
  }

  setEqLowB(value01) {
    this._sendCc(MAP.eqLowB.ch, MAP.eqLowB.cc, value01);
  }
}

module.exports = { MidiOutput };
