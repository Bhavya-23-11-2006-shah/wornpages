/**
 * WORNPAGES — Ambient Soundscape Synthesizer
 * Pure Web Audio API: 100% offline, zero external audio assets.
 * Features:
 *  - Soothing Rain Shower (pink noise with droplet resonance)
 *  - Authentic Vintage Vinyl Crackle (stylus friction + decaying dust pops & ticks)
 *  - Dreamy Warm Lo-Fi Ambient Chords (lush detuned triangle/sine harmonics with breathing LFO)
 *  - Page-turn chimes
 */

class AmbientSoundEngine {
  constructor() {
    this.ctx = null;
    this.isInitialized = false;
    this.isPlaying = false;

    // Bus Gains
    this.masterGain = null;
    this.rainGain = null;
    this.vinylGain = null;
    this.toneGain = null;

    // Audio nodes
    this.rainSource = null;
    this.vinylSource = null;
    this.toneNodes = [];

    // State levels (0.0 to 1.0)
    this.levels = {
      master: 0.75,
      rain: 0.5,
      vinyl: 0.65,
      tone: 0.55
    };

    // Enabled state per track
    this.enabled = {
      rain: true,
      vinyl: true,
      tone: true
    };
  }

  init() {
    if (this.isInitialized) return;
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) {
      console.warn('Web Audio API not supported in this browser.');
      return;
    }

    this.ctx = new AudioContext();

    // Master Bus
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.setValueAtTime(this.levels.master, this.ctx.currentTime);
    this.masterGain.connect(this.ctx.destination);

    // Channel Gain Buses
    this.rainGain = this.ctx.createGain();
    this.rainGain.gain.setValueAtTime(0, this.ctx.currentTime);
    this.rainGain.connect(this.masterGain);

    this.vinylGain = this.ctx.createGain();
    this.vinylGain.gain.setValueAtTime(0, this.ctx.currentTime);
    this.vinylGain.connect(this.masterGain);

    this.toneGain = this.ctx.createGain();
    this.toneGain.gain.setValueAtTime(0, this.ctx.currentTime);
    this.toneGain.connect(this.masterGain);

    this._setupRainGenerator();
    this._setupVinylCrackle();
    this._setupAmbientWarmDrone();

    this.isInitialized = true;
  }

  // 1. Soothing Rain Generator (Filtered Pink Noise + Droplet Variations)
  _setupRainGenerator() {
    const bufferSize = this.ctx.sampleRate * 3;
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);

    // Paul Kellet's Pink Noise algorithm
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.12;
      b6 = white * 0.115926;
    }

    const rainSource = this.ctx.createBufferSource();
    rainSource.buffer = buffer;
    rainSource.loop = true;

    const lowpass = this.ctx.createBiquadFilter();
    lowpass.type = 'lowpass';
    lowpass.frequency.setValueAtTime(900, this.ctx.currentTime);
    lowpass.Q.setValueAtTime(1.2, this.ctx.currentTime);

    rainSource.connect(lowpass);
    lowpass.connect(this.rainGain);
    rainSource.start();
    this.rainSource = rainSource;
  }

  // 2. Authentic Vinyl Crackle (Groove Hiss + Physical Decaying Dust Pops)
  _setupVinylCrackle() {
    const bufferSize = this.ctx.sampleRate * 4; // 4 second loop
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);

    // Baseline: warm turntable groove friction noise
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * 0.018;
    }

    // Populate with real physical needle pops: exponential decay pulses
    let i = 0;
    while (i < bufferSize) {
      // Average 30 to 45 crackle ticks per second
      const step = Math.floor(Math.random() * (this.ctx.sampleRate / 35)) + 120;
      i += step;
      if (i >= bufferSize - 200) break;

      // Click intensity: mix of subtle grain ticks and occasional distinct pops
      const isHeavyPop = Math.random() < 0.12;
      const clickAmp = isHeavyPop 
        ? (Math.random() * 0.6 + 0.4) * (Math.random() < 0.5 ? 1 : -1)
        : (Math.random() * 0.3 + 0.15) * (Math.random() < 0.5 ? 1 : -1);

      const clickLen = isHeavyPop 
        ? Math.floor(Math.random() * 140) + 60   // 1.5ms - 4.5ms
        : Math.floor(Math.random() * 60) + 25;   // 0.5ms - 1.8ms

      const decayFactor = clickLen * 0.35;

      for (let j = 0; j < clickLen && (i + j) < bufferSize; j++) {
        // Physical exponential decay curve
        const decay = Math.exp(-j / decayFactor);
        data[i + j] += clickAmp * decay * (Math.random() * 0.3 + 0.7);
      }
    }

    const vinylSource = this.ctx.createBufferSource();
    vinylSource.buffer = buffer;
    vinylSource.loop = true;

    // Filters for that distinct phonograph tonal character
    const highpass = this.ctx.createBiquadFilter();
    highpass.type = 'highpass';
    highpass.frequency.setValueAtTime(450, this.ctx.currentTime);

    const bandpass = this.ctx.createBiquadFilter();
    bandpass.type = 'bandpass';
    bandpass.frequency.setValueAtTime(2800, this.ctx.currentTime);
    bandpass.Q.setValueAtTime(1.1, this.ctx.currentTime);

    vinylSource.connect(highpass);
    highpass.connect(bandpass);
    bandpass.connect(this.vinylGain);

    vinylSource.start();
    this.vinylSource = vinylSource;
  }

  // 3. Dreamy Warm Lo-Fi Ambient Chords (Audible, rich harmonics + breathing filter)
  _setupAmbientWarmDrone() {
    // Beautiful Cmaj9 / Am9 jazz chord frequencies with audible harmonics:
    // C3 (130.81), G3 (196.00), C4 (261.63), E4 (329.63), G4 (392.00), B4 (493.88), D5 (587.33)
    const chordVoices = [
      { freq: 130.81, type: 'triangle', gain: 0.18 }, // Deep root
      { freq: 196.00, type: 'triangle', gain: 0.16 }, // Fifth
      { freq: 261.63, type: 'triangle', gain: 0.20 }, // Middle C
      { freq: 329.63, type: 'triangle', gain: 0.22 }, // Major Third
      { freq: 392.00, type: 'sine',     gain: 0.18 }, // High Fifth
      { freq: 493.88, type: 'sine',     gain: 0.16 }, // Major 7th
      { freq: 587.33, type: 'sine',     gain: 0.12 }  // 9th extension
    ];

    // Master filter for the chord synthesizer: warm lowpass
    const chordFilter = this.ctx.createBiquadFilter();
    chordFilter.type = 'lowpass';
    chordFilter.frequency.setValueAtTime(1100, this.ctx.currentTime);
    chordFilter.Q.setValueAtTime(1.8, this.ctx.currentTime);
    chordFilter.connect(this.toneGain);

    // Slow breathing LFO to modulate filter cutoff (dreamy swell)
    const lfo = this.ctx.createOscillator();
    const lfoGain = this.ctx.createGain();
    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(0.08, this.ctx.currentTime); // 12 second gentle cycle
    lfoGain.gain.setValueAtTime(320, this.ctx.currentTime);
    lfo.connect(lfoGain);
    lfoGain.connect(chordFilter.frequency);
    lfo.start();

    // Create detuned stereo-like pairs for each voice
    chordVoices.forEach(voice => {
      [-4, 4].forEach(detuneCents => {
        const osc = this.ctx.createOscillator();
        const vGain = this.ctx.createGain();

        osc.type = voice.type;
        osc.frequency.setValueAtTime(voice.freq, this.ctx.currentTime);
        osc.detune.setValueAtTime(detuneCents, this.ctx.currentTime);

        vGain.gain.setValueAtTime(voice.gain * 0.75, this.ctx.currentTime);

        osc.connect(vGain);
        vGain.connect(chordFilter);
        osc.start();

        this.toneNodes.push(osc);
      });
    });
  }

  // Toggle ambient sounds ON/OFF
  toggle() {
    if (!this.isInitialized) {
      this.init();
    }

    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume();
    }

    this.isPlaying = !this.isPlaying;
    this._applyAllGains(0.4);

    return this.isPlaying;
  }

  // Smoothly applies gain levels to buses
  _applyAllGains(rampTime = 0.3) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;

    const rainTarget = (this.isPlaying && this.enabled.rain) ? this.levels.rain : 0;
    const vinylTarget = (this.isPlaying && this.enabled.vinyl) ? this.levels.vinyl : 0;
    const toneTarget = (this.isPlaying && this.enabled.tone) ? this.levels.tone : 0;

    if (this.rainGain) this.rainGain.gain.setTargetAtTime(rainTarget, t, rampTime);
    if (this.vinylGain) this.vinylGain.gain.setTargetAtTime(vinylTarget, t, rampTime);
    if (this.toneGain) this.toneGain.gain.setTargetAtTime(toneTarget, t, rampTime);
  }

  // Adjust volume channel
  setVolume(channel, value) {
    if (!this.isInitialized) this.init();
    const val = parseFloat(value);
    this.levels[channel] = val;

    if (!this.isPlaying) return;
    const t = this.ctx.currentTime;

    if (channel === 'master' && this.masterGain) {
      this.masterGain.gain.setTargetAtTime(val, t, 0.05);
    } else if (channel === 'rain' && this.rainGain) {
      this.rainGain.gain.setTargetAtTime(this.enabled.rain ? val : 0, t, 0.05);
    } else if (channel === 'vinyl' && this.vinylGain) {
      this.vinylGain.gain.setTargetAtTime(this.enabled.vinyl ? val : 0, t, 0.05);
    } else if (channel === 'tone' && this.toneGain) {
      this.toneGain.gain.setTargetAtTime(this.enabled.tone ? val : 0, t, 0.05);
    }
  }

  // Toggle specific channel ON/OFF
  toggleChannel(channel, isEnabled) {
    if (!this.isInitialized) this.init();
    this.enabled[channel] = isEnabled;
    this._applyAllGains(0.1);
  }

  // Page-turn tactile paper chime
  playPageTurnSound() {
    if (!this.isInitialized) this.init();
    if (!this.ctx) return;
    if (this.ctx.state === 'suspended') this.ctx.resume();

    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(560, t);
    osc.frequency.exponentialRampToValueAtTime(360, t + 0.12);

    gain.gain.setValueAtTime(0.09, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);

    osc.connect(gain);
    gain.connect(this.masterGain || this.ctx.destination);

    osc.start(t);
    osc.stop(t + 0.15);
  }
}

window.AmbientAudio = new AmbientSoundEngine();
