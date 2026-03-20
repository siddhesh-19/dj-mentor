#!/usr/bin/env node
/**
 * DJ Mentor — main loop: MIDI → AI → WebSocket overlay (+ optional MIDI assist).
 */
const { MidiInputHandler, listDevices } = require('./midiInput');
const { MidiOutput } = require('./midiOutput');
const { AIEngine } = require('./aiEngine');
const { createServer } = require('./server');

const DEV = process.env.NODE_ENV === 'development';

function logDevices() {
  const { inputs, outputs } = listDevices();
  console.log('[MIDI] Inputs:');
  inputs.forEach((n, i) => console.log(`  ${i + 1}. ${n}`));
  console.log('[MIDI] Outputs:');
  outputs.forEach((n, i) => console.log(`  ${i + 1}. ${n}`));
}

let assistRampTimer = null;

function smoothCrossfaderToCenter(midiOut, from) {
  if (assistRampTimer) {
    clearInterval(assistRampTimer);
    assistRampTimer = null;
  }
  const target = 0.5;
  const steps = 12;
  let i = 0;
  let pos = from;
  assistRampTimer = setInterval(() => {
    i += 1;
    pos += (target - pos) * 0.35;
    midiOut.setCrossfader(pos);
    if (i >= steps || Math.abs(pos - target) < 0.02) {
      midiOut.setCrossfader(target);
      clearInterval(assistRampTimer);
      assistRampTimer = null;
    }
  }, 40);
}

function run() {
  logDevices();

  const srv = createServer();
  const midiIn = new MidiInputHandler();
  const midiOut = new MidiOutput();
  const ai = new AIEngine();

  midiOut.connect();

  srv.setOnAssistChange((assist) => {
    console.log(`[Mentor] Mode: ${assist ? 'Assist' : 'Learn'}`);
    srv.broadcast({
      type: 'event',
      payload: {
        type: 'success',
        message: assist ? '🤖 Assist mode on' : '📖 Learn mode — feedback only',
      },
    });
  });

  srv.listen(() => {});

  midiIn.on('state', (state) => {
    const events = ai.process(state);
    const assist = srv.getAssistMode();
    for (const payload of events) {
      let out = payload;
      if (assist && payload.message.includes('Bass clash')) {
        midiOut.setEqLowA(0.35);
        midiOut.setEqLowB(0.35);
        out = {
          type: 'warning',
          message: '❌ Bass clash — reducing low EQ',
        };
      }
      srv.broadcast({ type: 'event', payload: out });

      if (!assist) continue;

      const text = payload.message;
      if (text.includes('too fast') || text.includes('not matched') || text.includes('off the beat')) {
        smoothCrossfaderToCenter(midiOut, state.crossfader);
        srv.broadcast({
          type: 'event',
          payload: {
            type: 'warning',
            message: '🤖 Centering crossfader (assist)',
          },
        });
      }
    }
  });

  if (!midiIn.connect()) {
    console.error('[Mentor] MIDI input not available — overlay still runs for UI test');
  }

  const shutdown = () => {
    if (assistRampTimer) clearInterval(assistRampTimer);
    midiIn.disconnect();
    midiOut.disconnect();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  if (DEV) {
    console.log('[Mentor] Dev mode: all MIDI messages are logged');
  }
}

run();
