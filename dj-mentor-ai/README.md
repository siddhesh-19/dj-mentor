# DJ Mentor (MVP)

Node.js sidecar: reads DJ controller MIDI, runs lightweight coaching heuristics, pushes events to a browser overlay over WebSocket, and optionally sends MIDI CCs (assist).

## Run

```bash
npm install
npm start          # production-style logs
npm run dev        # logs every MIDI CC/note
```

Open **http://localhost:3847/** (or set `PORT`). Use a transparent browser source (e.g. OBS) if you want a true overlay.

## MIDI ports

On start, the app lists inputs/outputs. Set explicit names if needed:

- `MIDI_INPUT_NAME` — match a name from the printed list
- `MIDI_OUTPUT_NAME` — for assist; often a **virtual MIDI bus** that Rekordbox listens to, or the same controller if it accepts MIDI-in

## Mapping CCs to your controller

Defaults in `midiInput.js` are placeholders. Watch **`npm run dev`** and note `controller` / `channel` for crossfader, tempo, EQ, then set env vars, e.g.:

`DJM_CROSSFADER_CC`, `DJM_CROSSFADER_CH`, `DJM_TEMPO_A_CC`, `DJM_TEMPO_B_CC`, `DJM_EQ_LOW_A_CC`, … (see `midiInput.js`).

Enable **MIDI clock** from Rekordbox if you want “off the beat” detection to activate.

## Modes

- **Learn** — feedback only  
- **Assist** — nudges crossfader toward center on harsh transition errors; pulls both lows down on bass-clash warnings
