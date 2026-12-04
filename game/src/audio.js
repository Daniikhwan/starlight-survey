// Synthesised sound only: every effect is an oscillator or filtered noise built in WebAudio,
// so the game ships no audio files and makes no network request. The engine starts on the
// first user gesture (browsers block audio before one) and stays silent until then.
export function createAudio() {
  let context = null;
  let master = null;
  let thrustGain = null;
  let thrustSource = null;
  let muted = false;

  function ensure() {
    if (context !== null) return true;
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      context = new AudioContext();
      master = context.createGain();
      master.gain.value = 0.5;
      master.connect(context.destination);
      // A looping brown-noise bed for the thruster, silent until thrusting.
      const length = context.sampleRate * 2;
      const buffer = context.createBuffer(1, length, context.sampleRate);
      const data = buffer.getChannelData(0);
      let last = 0;
      for (let index = 0; index < length; index += 1) {
        const white = Math.random() * 2 - 1;
        last = (last + 0.02 * white) / 1.02;
        data[index] = last * 3.5;
      }
      thrustSource = context.createBufferSource();
      thrustSource.buffer = buffer;
      thrustSource.loop = true;
      const filter = context.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 320;
      thrustGain = context.createGain();
      thrustGain.gain.value = 0;
      thrustSource.connect(filter);
      filter.connect(thrustGain);
      thrustGain.connect(master);
      thrustSource.start();
      return true;
    } catch {
      context = null;
      return false;
    }
  }

  function tone(freq, dur, type, volume, when = 0, slideTo = null) {
    if (context === null || muted) return;
    const start = context.currentTime + when;
    const osc = context.createOscillator();
    const gain = context.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (slideTo !== null) osc.frequency.exponentialRampToValueAtTime(slideTo, start + dur);
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(volume, start + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    osc.connect(gain);
    gain.connect(master);
    osc.start(start);
    osc.stop(start + dur + 0.05);
  }

  return {
    /** Call on the first gesture; safe to call any time. */
    unlock() {
      if (ensure() && context.state === 'suspended') context.resume().catch(() => {});
    },
    setMuted(value) {
      muted = value;
      if (master !== null) master.gain.value = muted ? 0 : 0.5;
    },
    isMuted() {
      return muted;
    },
    /** The thruster hum follows the ship: on while thrusting, off otherwise. */
    setThrust(on) {
      if (context === null || thrustGain === null || muted) return;
      thrustGain.gain.setTargetAtTime(on ? 0.16 : 0, context.currentTime, 0.08);
    },
    scanPing() {
      tone(880, 0.35, 'sine', 0.22, 0, 1320);
      tone(1320, 0.3, 'sine', 0.12, 0.12);
    },
    discovery() {
      // A rising major arpeggio: the moment a discovery lands.
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((freq, index) => tone(freq, 0.5, 'triangle', 0.2, index * 0.09));
      tone(1568, 0.7, 'sine', 0.1, 0.36);
    },
    hit() {
      tone(140, 0.25, 'square', 0.25, 0, 60);
    },
    dock() {
      tone(392, 0.18, 'triangle', 0.2);
      tone(523.25, 0.25, 'triangle', 0.2, 0.1);
    },
    sold() {
      tone(1046.5, 0.12, 'sine', 0.15);
      tone(1318.5, 0.2, 'sine', 0.15, 0.08);
    },
    flare() {
      tone(220, 0.8, 'sawtooth', 0.1, 0, 110);
    },
    win() {
      const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
      notes.forEach((freq, index) => tone(freq, 0.6, 'triangle', 0.2, index * 0.12));
    },
  };
}
