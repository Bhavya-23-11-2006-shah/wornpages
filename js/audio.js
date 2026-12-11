/**
 * WORNPAGES — Ambient Soundscape Synthesizer
 * Pure Web Audio API: 100% offline, zero external audio assets.
 * Features:
 *  - Soothing Rain Shower (pink noise with droplet resonance)
 *  - Authentic Vintage Vinyl Crackle (stylus friction + decaying dust pops & ticks)
 *  - Dreamy Warm Lo-Fi Ambient Chords (lush detuned triangle/sine harmonics with breathing LFO)
 *  - Page-turn chimes
 *  - One mood preset per poem: the mix and the chord glide to fit the poem on screen
 */

// Chord voice shapes: 4 warm triangles under 3 soft sines
const CHORD_TYPES = ['triangle', 'triangle', 'triangle', 'triangle', 'sine', 'sine', 'sine'];
const CHORD_GAINS = [0.18, 0.16, 0.20, 0.22, 0.18, 0.16, 0.12];

// One preset per poem mood. The key is the data-tag of the poem in index.html.
// rain / vinyl / tone scale the slider levels (1 = keep the saved slider level).
// chord = 7 frequencies, low to high.
const AMBIENT_MOODS = {
  default: {
    emoji: '🎧', name: 'Cover · quiet hush',
    rain: 1, vinyl: 1, tone: 1,
    rainCutoff: 900, vinylCenter: 2800, chordCutoff: 1100, lfoRate: 0.08,
    chord: [130.81, 196.00, 261.63, 329.63, 392.00, 493.88, 587.33]
  },
  love: {
    emoji: '♡', name: 'Love · warm hum',
    rain: 0.7, vinyl: 1.0, tone: 1.05,
    rainCutoff: 1000, vinylCenter: 2800, chordCutoff: 1250, lfoRate: 0.08,
    chord: [87.31, 130.81, 174.61, 220.00, 261.63, 329.63, 392.00]
  },
  math: {
    emoji: '➗', name: 'Calculator · clean and bright',
    rain: 0.3, vinyl: 0.6, tone: 1.15,
    rainCutoff: 1500, vinylCenter: 3400, chordCutoff: 1700, lfoRate: 0.13,
    chord: [146.83, 220.00, 261.63, 293.66, 349.23, 440.00, 523.25]
  },
  moon: {
    emoji: '☽', name: 'Moon · night shimmer',
    rain: 0.45, vinyl: 0.55, tone: 1.2,
    rainCutoff: 800, vinylCenter: 2600, chordCutoff: 1000, lfoRate: 0.055,
    chord: [116.54, 174.61, 233.08, 293.66, 349.23, 440.00, 523.25]
  },
  night: {
    emoji: '✦', name: 'Night · dark and deep',
    rain: 0.55, vinyl: 1.1, tone: 0.7,
    rainCutoff: 600, vinylCenter: 2200, chordCutoff: 700, lfoRate: 0.045,
    chord: [73.42, 110.00, 146.83, 174.61, 220.00, 261.63, 329.63]
  },
  railway: {
    emoji: '🚂', name: 'Rail-track · low rumble',
    rain: 0.5, vinyl: 1.25, tone: 0.7,
    rainCutoff: 480, vinylCenter: 1800, chordCutoff: 620, lfoRate: 0.16,
    chord: [65.41, 98.00, 130.81, 196.00, 261.63, 392.00, 523.25]
  },
  drop: {
    emoji: '💧', name: 'The Drop · wet rain',
    rain: 1.35, vinyl: 0.5, tone: 0.8,
    rainCutoff: 2000, vinylCenter: 3200, chordCutoff: 1400, lfoRate: 0.1,
    chord: [110.00, 164.81, 220.00, 261.63, 329.63, 493.88, 587.33]
  },
  truth: {
    emoji: '👣', name: 'Barefoot · earthy calm',
    rain: 0.35, vinyl: 1.0, tone: 1.0,
    rainCutoff: 700, vinylCenter: 2400, chordCutoff: 850, lfoRate: 0.065,
    chord: [98.00, 146.83, 196.00, 246.94, 293.66, 392.00, 440.00]
  }
};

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

    // Nodes that the poem mood retunes
    this.rainFilter = null;
    this.vinylBand = null;
    this.chordFilter = null;
    this.lfo = null;
    this.lfoGain = null;
    this.voices = [];

    // The poem mood on screen. A new mood glides in, it never jumps.
    this.currentMood = 'default';
    this.mood = AMBIENT_MOODS.default;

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
    lowpass.frequency.setValueAtTime(this.mood.rainCutoff, this.ctx.currentTime);
    lowpass.Q.setValueAtTime(1.2, this.ctx.currentTime);

    rainSource.connect(lowpass);
    lowpass.connect(this.rainGain);
    rainSource.start();
    this.rainSource = rainSource;
    this.rainFilter = lowpass;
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
    bandpass.frequency.setValueAtTime(this.mood.vinylCenter, this.ctx.currentTime);
    bandpass.Q.setValueAtTime(1.1, this.ctx.currentTime);

    vinylSource.connect(highpass);
    highpass.connect(bandpass);
    bandpass.connect(this.vinylGain);

    vinylSource.start();
    this.vinylSource = vinylSource;
    this.vinylBand = bandpass;
  }

  // 3. Dreamy Warm Lo-Fi Ambient Chords (Audible, rich harmonics + breathing filter)
  _setupAmbientWarmDrone() {
    // The chord starts on the mood that is already on screen
    const chord = this.mood.chord;

    // Master filter for the chord synthesizer: warm lowpass
    const chordFilter = this.ctx.createBiquadFilter();
    chordFilter.type = 'lowpass';
    chordFilter.frequency.setValueAtTime(this.mood.chordCutoff, this.ctx.currentTime);
    chordFilter.Q.setValueAtTime(1.8, this.ctx.currentTime);
    chordFilter.connect(this.toneGain);

    // Slow breathing LFO to modulate filter cutoff (dreamy swell)
    const lfo = this.ctx.createOscillator();
    const lfoGain = this.ctx.createGain();
    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(this.mood.lfoRate, this.ctx.currentTime);
    lfoGain.gain.setValueAtTime(320, this.ctx.currentTime);
    lfo.connect(lfoGain);
    lfoGain.connect(chordFilter.frequency);
    lfo.start();

    // Create detuned stereo-like pairs for each voice
    this.voices = chord.map((freq, index) => {
      const gain = CHORD_GAINS[index] || 0.14;
      const type = CHORD_TYPES[index] || 'sine';

      return [-4, 4].map(detuneCents => {
        const osc = this.ctx.createOscillator();
        const vGain = this.ctx.createGain();

        osc.type = type;
        osc.frequency.setValueAtTime(freq, this.ctx.currentTime);
        osc.detune.setValueAtTime(detuneCents, this.ctx.currentTime);

        vGain.gain.setValueAtTime(gain * 0.75, this.ctx.currentTime);

        osc.connect(vGain);
        vGain.connect(chordFilter);
        osc.start();

        this.toneNodes.push(osc);
        return osc;
      });
    });

    this.chordFilter = chordFilter;
    this.lfo = lfo;
    this.lfoGain = lfoGain;
  }

  // Every poem brings its own air: mix, chord, filters and breathing speed glide over.
  setMood(id) {
    const mood = AMBIENT_MOODS[id] || AMBIENT_MOODS.default;
    if (this.currentMood === id) return;
    this.currentMood = id;
    this.mood = mood;

    // The preset is remembered while sound is off, and used by init()
    if (!this.isInitialized || !this.ctx) return;

    const t = this.ctx.currentTime;
    const glide = 1.8;

    mood.chord.forEach((freq, index) => {
      const pair = this.voices[index];
      if (!pair) return;
      pair.forEach(osc => osc.frequency.setTargetAtTime(freq, t, glide));
    });

    if (this.chordFilter) this.chordFilter.frequency.setTargetAtTime(mood.chordCutoff, t, glide);
    if (this.lfo) this.lfo.frequency.setTargetAtTime(mood.lfoRate, t, glide);
    if (this.rainFilter) this.rainFilter.frequency.setTargetAtTime(mood.rainCutoff, t, glide);
    if (this.vinylBand) this.vinylBand.frequency.setTargetAtTime(mood.vinylCenter, t, glide);

    this._applyAllGains(glide);
  }

  // Panel label for the current mood
  getMoodLabel(id) {
    const mood = AMBIENT_MOODS[id] || AMBIENT_MOODS.default;
    return `${mood.emoji} ${mood.name}`;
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

  // Scale one slider level by the poem mood
  _mixed(channel, value) {
    const mood = this.mood || AMBIENT_MOODS.default;
    const scale = typeof mood[channel] === 'number' ? mood[channel] : 1;
    return Math.max(0, Math.min(1, parseFloat(value) * scale));
  }

  // Smoothly applies gain levels to buses
  _applyAllGains(rampTime = 0.3) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;

    const rainTarget = (this.isPlaying && this.enabled.rain) ? this._mixed('rain', this.levels.rain) : 0;
    const vinylTarget = (this.isPlaying && this.enabled.vinyl) ? this._mixed('vinyl', this.levels.vinyl) : 0;
    const toneTarget = (this.isPlaying && this.enabled.tone) ? this._mixed('tone', this.levels.tone) : 0;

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
      this.rainGain.gain.setTargetAtTime(this.enabled.rain ? this._mixed('rain', val) : 0, t, 0.05);
    } else if (channel === 'vinyl' && this.vinylGain) {
      this.vinylGain.gain.setTargetAtTime(this.enabled.vinyl ? this._mixed('vinyl', val) : 0, t, 0.05);
    } else if (channel === 'tone' && this.toneGain) {
      this.toneGain.gain.setTargetAtTime(this.enabled.tone ? this._mixed('tone', val) : 0, t, 0.05);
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
