/**
 * Heuristic DJ coaching from normalized MIDI state (no audio).
 */

const BPM_DIFF_WARN = Number(process.env.DJM_BPM_DIFF_WARN || 0.12);
const CROSSFADER_JERK = Number(process.env.DJM_CROSSFADER_JERK || 2.5); // per second, 0–1 scale
const EQ_LOW_CLASH = Number(process.env.DJM_EQ_LOW_CLASH || 0.72);
const BOTH_DECKS_MIX_ZONE = [0.25, 0.75]; // crossfader in middle → both audible

function inMixZone(cf) {
  return cf >= BOTH_DECKS_MIX_ZONE[0] && cf <= BOTH_DECKS_MIX_ZONE[1];
}

/** @returns {boolean|null} true = on beat (recent MIDI clock), false = off beat, null = unknown */
function beatPhaseAligned(state) {
  if (state.lastClockAt == null) return null;
  const age = Date.now() - state.lastClockAt;
  if (age > 500) return null;
  const tick = state.midiClockTicks % 24;
  return tick <= 2;
}

class AIEngine {
  constructor() {
    this.prevCrossfader = 0.5;
    this.prevCrossT = Date.now();
    this.lastEvents = new Map();
    this._wasPlayingA = false;
    this._wasPlayingB = false;
  }

  _dedupe(key, minMs) {
    const now = Date.now();
    const last = this.lastEvents.get(key) || 0;
    if (now - last < minMs) return false;
    this.lastEvents.set(key, now);
    return true;
  }

  /**
   * @returns {Array<{ type: 'warning'|'error'|'success', message: string }>}
   */
  process(state) {
    const out = [];
    const now = Date.now();
    const dt = Math.max(1, now - this.prevCrossT) / 1000;
    const cf = state.crossfader;
    const dCf = Math.abs(cf - this.prevCrossfader) / dt;

    const tempoDiff = Math.abs(state.deckA.tempo - state.deckB.tempo);

    if (tempoDiff > BPM_DIFF_WARN && this._dedupe('bpm', 2000)) {
      out.push({
        type: 'warning',
        message: '⚠️ BPM mismatch between decks',
      });
    }

    if (dCf > CROSSFADER_JERK && this._dedupe('jerk', 1200)) {
      out.push({
        type: 'error',
        message: '❌ Crossfader moved too fast — ease the blend',
      });
    }

    const aligned = beatPhaseAligned(state);
    const moved = Math.abs(cf - this.prevCrossfader) > 0.04;
    if (
      moved &&
      tempoDiff > BPM_DIFF_WARN * 0.85 &&
      this._dedupe('badtrans', 1500)
    ) {
      out.push({
        type: 'error',
        message: '❌ Transition while tempos are not matched',
      });
    } else if (moved && aligned === false && this._dedupe('phase', 1800)) {
      out.push({
        type: 'error',
        message: '❌ Crossfader moved off the beat (MIDI clock)',
      });
    }

    if (
      inMixZone(cf) &&
      state.deckA.eqLow > EQ_LOW_CLASH &&
      state.deckB.eqLow > EQ_LOW_CLASH &&
      this._dedupe('eq', 2200)
    ) {
      out.push({
        type: 'warning',
        message: '⚠️ Bass clash — both lows are wide open',
      });
    }

    if (
      moved &&
      dCf < CROSSFADER_JERK * 0.35 &&
      tempoDiff < BPM_DIFF_WARN * 0.6 &&
      this._dedupe('smooth', 2500)
    ) {
      out.push({
        type: 'success',
        message: '✅ Perfect transition',
      });
    }

    const playEdge =
      state.deckA.playing !== this._wasPlayingA || state.deckB.playing !== this._wasPlayingB;
    this._wasPlayingA = state.deckA.playing;
    this._wasPlayingB = state.deckB.playing;
    if (playEdge && tempoDiff < BPM_DIFF_WARN * 0.5 && this._dedupe('drop', 3000)) {
      out.push({
        type: 'success',
        message: '✅ Nice timing on that play',
      });
    }

    this.prevCrossfader = cf;
    this.prevCrossT = now;

    return out;
  }
}

module.exports = { AIEngine };
