/**
 * Multi-Layer Dynamic Motorsport Audio Engine (Web Audio API):
 * - 4-Layer Engine Crossfade (Idle Rumble, Low-Mid Growl, High-RPM Scream, Off-Throttle Overrun) driven by RPM & Load
 * - Exhaust Backfire Pop/Bang on upshift cut & high-RPM lift-off
 * - Progressive Tire Squeal (scales with combined Slip Ratio & Slip Angle)
 * - Kerb Rumble & Gravel/Pebble Underbody Ping SFX
 * - Linear Speed-Dependent Wind Rush Noise
 * - Real-time Acoustic Reverb (Convolver wall reflection near guardrails) & Camera LPF Occlusion (Chase vs Cockpit)
 * - 8 Original Eurobeat Synth BGM Tracks + Custom MP3 Import
 */

export interface BgmTrackMeta {
  index: number;
  title: string;
  bpm: number;
  rootMidi: number;
  scale: number[];
  pattern: number[];
}

export const BGM_TRACKS: BgmTrackMeta[] = [
  { index: 0, title: 'Midnight Touge Overdrive', bpm: 154, rootMidi: 57, scale: [0, 2, 3, 5, 7, 8, 10, 12], pattern: [0, 4, 5, 4, 7, 5, 4, 2, 0, 4, 5, 7, 8, 7, 5, 4] },
  { index: 1, title: 'Akina Downhill Spark', bpm: 160, rootMidi: 60, scale: [0, 2, 3, 5, 7, 10, 12, 14], pattern: [0, 3, 5, 7, 6, 5, 3, 2, 0, 5, 7, 6, 5, 3, 2, 0] },
  { index: 2, title: 'Harbor Neon Drift', bpm: 150, rootMidi: 55, scale: [0, 2, 4, 5, 7, 9, 11, 12], pattern: [0, 2, 4, 7, 4, 2, 5, 4, 2, 0, 4, 7, 9, 7, 5, 4] },
  { index: 3, title: 'Sakura Turbo Pulse', bpm: 156, rootMidi: 62, scale: [0, 1, 5, 7, 8, 12, 13, 17], pattern: [0, 2, 3, 5, 4, 3, 2, 1, 0, 3, 5, 6, 5, 3, 2, 0] },
  { index: 4, title: 'Spiral Tower Rush', bpm: 162, rootMidi: 53, scale: [0, 2, 3, 5, 7, 8, 11, 12], pattern: [0, 0, 4, 5, 7, 5, 4, 3, 2, 4, 7, 6, 5, 4, 2, 0] },
  { index: 5, title: 'Formosa Highway Beat', bpm: 152, rootMidi: 58, scale: [0, 2, 4, 7, 9, 12, 14, 16], pattern: [0, 2, 3, 4, 5, 4, 3, 2, 0, 3, 4, 6, 5, 4, 2, 0] },
  { index: 6, title: 'Volcanic Apex Fury', bpm: 164, rootMidi: 52, scale: [0, 1, 4, 5, 7, 8, 10, 12], pattern: [0, 1, 2, 4, 5, 4, 2, 1, 0, 4, 5, 7, 5, 4, 2, 1] },
  { index: 7, title: 'Cyber City Euro-Synth', bpm: 158, rootMidi: 59, scale: [0, 2, 3, 6, 7, 9, 11, 12], pattern: [0, 4, 2, 5, 7, 5, 4, 2, 0, 5, 7, 4, 6, 5, 2, 0] },
];

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export interface EngineAudioFrame {
  rpmRatio: number; // 0..1
  throttleLoad: number; // 0..1
  speedKmh: number;
  tireSlip: number; // 0..1 combined front/rear slip
  isNitro: boolean;
  onKerb: boolean;
  wallProximity: number; // 0 (open road) .. 1 (hugging guardrail -> wall reverb reflection!)
  cockpitCam: boolean; // true -> muffled interior cabin LPF occlusion
}

class AudioSynth {
  private ctx: AudioContext | null = null;
  private sfxGain: GainNode | null = null;
  private bgmGain: GainNode | null = null;

  // Master vehicle acoustic bus (LPF for Cockpit occlusion + Convolver Reverb for guardrail reflection!)
  private vehicleBus: GainNode | null = null;
  private occlusionFilter: BiquadFilterNode | null = null;
  private reverbSend: GainNode | null = null;
  private convolver: ConvolverNode | null = null;

  // 4-Layer Engine Oscillators + Crossfade Gains
  private oscIdle: OscillatorNode | null = null;
  private oscLow: OscillatorNode | null = null;
  private oscHigh: OscillatorNode | null = null;
  private oscOverrun: OscillatorNode | null = null;
  private gainIdle: GainNode | null = null;
  private gainLow: GainNode | null = null;
  private gainHigh: GainNode | null = null;
  private gainOverrun: GainNode | null = null;
  private engineToneFilter: BiquadFilterNode | null = null;

  // Road/Tire/Wind noise layers
  private noiseSrc: AudioBufferSourceNode | null = null;
  private screechFilter: BiquadFilterNode | null = null;
  private screechGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;
  private kerbFilter: BiquadFilterNode | null = null;
  private kerbGain: GainNode | null = null;

  private bgmTimer: number | null = null;
  private bgmStep = 0;
  private bgmTrackIndex = 0;
  private sfxVolume = 0.7;
  private bgmVolume = 0.7;
  private runningEngine = false;
  private customAudioEl: HTMLAudioElement | null = null;
  private customAudioUrl: string | null = null;
  private lastGravelPingMs = 0;

  public unlock(): void {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = this.sfxVolume;
      this.sfxGain.connect(this.ctx.destination);

      this.bgmGain = this.ctx.createGain();
      this.bgmGain.gain.value = this.bgmVolume * 0.26;
      this.bgmGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  public setVolumes(sfx: number, bgm: number): void {
    this.sfxVolume = Math.max(0, Math.min(1, sfx / 100));
    this.bgmVolume = Math.max(0, Math.min(1, bgm / 100));
    if (this.sfxGain) this.sfxGain.gain.value = this.sfxVolume;
    if (this.bgmGain) this.bgmGain.gain.value = this.bgmVolume * 0.26;
    if (this.customAudioEl) this.customAudioEl.volume = this.bgmVolume;
  }

  public setTrackIndex(idx: number): void {
    this.bgmTrackIndex = ((idx % BGM_TRACKS.length) + BGM_TRACKS.length) % BGM_TRACKS.length;
    if (this.bgmTimer !== null) {
      this.stopBgm();
      this.startBgm();
    }
  }

  public loadCustomMusicFile(file: File): string {
    if (this.customAudioUrl) URL.revokeObjectURL(this.customAudioUrl);
    this.customAudioUrl = URL.createObjectURL(file);
    if (!this.customAudioEl) {
      this.customAudioEl = new Audio();
      this.customAudioEl.loop = true;
    }
    this.customAudioEl.src = this.customAudioUrl;
    this.customAudioEl.volume = this.bgmVolume;
    this.stopSynthLoopOnly();
    this.customAudioEl.play().catch(() => {});
    return file.name;
  }

  public clearCustomMusic(): void {
    if (this.customAudioEl) {
      this.customAudioEl.pause();
      this.customAudioEl.src = '';
    }
    if (this.customAudioUrl) {
      URL.revokeObjectURL(this.customAudioUrl);
      this.customAudioUrl = null;
    }
  }

  /** Creates a synthetic stereo impulse response for realistic concrete guardrail / canyon / tunnel reflections */
  private createReverbImpulse(ctx: AudioContext): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * 0.42);
    const buf = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = buf.getChannelData(ch);
      for (let i = 0; i < length; i++) {
        const decay = Math.pow(1 - i / length, 2.8);
        // Distinct early slapback reflection at ~18ms simulating guardrail wall bounce!
        const slap = i === Math.floor(ctx.sampleRate * 0.018) ? 0.85 : 0;
        data[i] = ((Math.random() * 2 - 1) * 0.45 + slap) * decay;
      }
    }
    return buf;
  }

  public startEngine(): void {
    this.unlock();
    if (!this.ctx || !this.sfxGain || this.runningEngine) return;
    this.runningEngine = true;
    const ctx = this.ctx;

    // Acoustic Bus: vehicleBus -> occlusionFilter (LPF) -> sfxGain (+ parallel Convolver reverb send!)
    this.vehicleBus = ctx.createGain();
    this.vehicleBus.gain.value = 1.0;

    this.occlusionFilter = ctx.createBiquadFilter();
    this.occlusionFilter.type = 'lowpass';
    this.occlusionFilter.frequency.value = 12000;
    this.occlusionFilter.Q.value = 0.8;

    this.convolver = ctx.createConvolver();
    this.convolver.buffer = this.createReverbImpulse(ctx);
    this.reverbSend = ctx.createGain();
    this.reverbSend.gain.value = 0.08;

    this.vehicleBus.connect(this.occlusionFilter);
    this.occlusionFilter.connect(this.sfxGain);
    this.occlusionFilter.connect(this.reverbSend);
    this.reverbSend.connect(this.convolver);
    this.convolver.connect(this.sfxGain);

    // 4-Layer Engine Tone Bus
    this.engineToneFilter = ctx.createBiquadFilter();
    this.engineToneFilter.type = 'lowpass';
    this.engineToneFilter.frequency.value = 900;
    this.engineToneFilter.connect(this.vehicleBus);

    // Layer 1: Idle sub-rumble
    this.oscIdle = ctx.createOscillator();
    this.oscIdle.type = 'triangle';
    this.gainIdle = ctx.createGain();
    this.gainIdle.gain.value = 0.08;
    this.oscIdle.connect(this.gainIdle);
    this.gainIdle.connect(this.engineToneFilter);

    // Layer 2: Low-mid growl
    this.oscLow = ctx.createOscillator();
    this.oscLow.type = 'sawtooth';
    this.gainLow = ctx.createGain();
    this.gainLow.gain.value = 0.04;
    this.oscLow.connect(this.gainLow);
    this.gainLow.connect(this.engineToneFilter);

    // Layer 3: High-RPM touge screamer
    this.oscHigh = ctx.createOscillator();
    this.oscHigh.type = 'sawtooth';
    this.gainHigh = ctx.createGain();
    this.gainHigh.gain.value = 0;
    this.oscHigh.connect(this.gainHigh);
    this.gainHigh.connect(this.engineToneFilter);

    // Layer 4: Off-throttle deceleration overrun burble
    this.oscOverrun = ctx.createOscillator();
    this.oscOverrun.type = 'square';
    this.gainOverrun = ctx.createGain();
    this.gainOverrun.gain.value = 0;
    this.oscOverrun.connect(this.gainOverrun);
    this.gainOverrun.connect(this.engineToneFilter);

    this.oscIdle.start();
    this.oscLow.start();
    this.oscHigh.start();
    this.oscOverrun.start();

    // Shared White Noise Loop for Tire Screech + Wind Rush + Kerb Rumble
    const bufSize = ctx.sampleRate * 2;
    const noiseBuf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    for (let i = 0; i < bufSize; i++) data[i] = Math.random() * 2 - 1;
    this.noiseSrc = ctx.createBufferSource();
    this.noiseSrc.buffer = noiseBuf;
    this.noiseSrc.loop = true;

    // Tire Screech
    this.screechFilter = ctx.createBiquadFilter();
    this.screechFilter.type = 'bandpass';
    this.screechFilter.frequency.value = 1480;
    this.screechFilter.Q.value = 6.2;
    this.screechGain = ctx.createGain();
    this.screechGain.gain.value = 0;
    this.noiseSrc.connect(this.screechFilter);
    this.screechFilter.connect(this.screechGain);
    this.screechGain.connect(this.vehicleBus);

    // Speed-Linear Wind Rush Noise
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass';
    this.windFilter.frequency.value = 420;
    this.windFilter.Q.value = 1.2;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    this.noiseSrc.connect(this.windFilter);
    this.windFilter.connect(this.windGain);
    this.windGain.connect(this.vehicleBus);

    // Kerb Rumble Noise
    this.kerbFilter = ctx.createBiquadFilter();
    this.kerbFilter.type = 'lowpass';
    this.kerbFilter.frequency.value = 210;
    this.kerbGain = ctx.createGain();
    this.kerbGain.gain.value = 0;
    this.noiseSrc.connect(this.kerbFilter);
    this.kerbFilter.connect(this.kerbGain);
    this.kerbGain.connect(this.vehicleBus);

    this.noiseSrc.start();
  }

  public updateEngine(frame: EngineAudioFrame): void {
    if (!this.ctx || !this.runningEngine || !this.oscIdle || !this.oscLow || !this.oscHigh || !this.oscOverrun) {
      return;
    }
    const now = this.ctx.currentTime;
    const r = Math.max(0, Math.min(1, frame.rpmRatio));
    const load = Math.max(0, Math.min(1, frame.throttleLoad));

    // Pitch-shift all 4 layers smoothly with RPM
    const fBase = 48 + r * 145 + (frame.isNitro ? 26 : 0);
    this.oscIdle.frequency.setTargetAtTime(fBase * 0.9, now, 0.03);
    this.oscLow.frequency.setTargetAtTime(fBase * 1.5, now, 0.03);
    this.oscHigh.frequency.setTargetAtTime(fBase * 3.02, now, 0.03);
    this.oscOverrun.frequency.setTargetAtTime(fBase * 0.74, now, 0.04);

    // 4-Layer Crossfade Curves driven by RPM & Throttle Load
    const wIdle = Math.max(0, 1 - r * 2.4) * 0.11;
    const wLow = Math.sin(Math.min(1, r * 1.25) * Math.PI) * (0.04 + load * 0.075);
    const wHigh = Math.pow(Math.max(0, r - 0.35) / 0.65, 1.5) * (0.03 + load * 0.085);
    const wOverrun = (1 - load) * Math.max(0, r - 0.25) * 0.06;

    this.gainIdle!.gain.setTargetAtTime(wIdle, now, 0.04);
    this.gainLow!.gain.setTargetAtTime(wLow, now, 0.04);
    this.gainHigh!.gain.setTargetAtTime(wHigh, now, 0.04);
    this.gainOverrun!.gain.setTargetAtTime(wOverrun, now, 0.04);

    // Load opens engine intake brightness
    this.engineToneFilter!.frequency.setTargetAtTime(
      320 + r * 1150 + load * 620 + (frame.isNitro ? 700 : 0),
      now,
      0.04
    );

    // Progressive Tire Squeal (proportional to combined Slip Ratio / Slip Angle)
    const targetScreech = frame.speedKmh > 25 ? Math.min(0.13, frame.tireSlip * 0.13) : 0;
    this.screechGain!.gain.setTargetAtTime(targetScreech, now, 0.04);
    this.screechFilter!.frequency.setTargetAtTime(1180 + frame.tireSlip * 740, now, 0.05);

    // Linear Speed Wind Rush
    const windAmt = Math.min(0.095, Math.max(0, (frame.speedKmh - 40) / 180) * 0.095);
    this.windGain!.gain.setTargetAtTime(windAmt, now, 0.08);
    this.windFilter!.frequency.setTargetAtTime(280 + frame.speedKmh * 3.8, now, 0.08);

    // Kerb Rumble + Random Gravel/Pebble Underbody Pings!
    const kerbAmt = frame.onKerb && frame.speedKmh > 18 ? 0.16 : 0;
    this.kerbGain!.gain.setTargetAtTime(kerbAmt, now, 0.03);
    if (frame.onKerb && frame.speedKmh > 35 && performance.now() - this.lastGravelPingMs > 160) {
      this.lastGravelPingMs = performance.now();
      if (Math.random() < 0.65) this.playGravelPing();
    }

    // Cockpit vs Chase Cam LPF Occlusion + Guardrail Proximity Reverb Reflection!
    const targetLpf = frame.cockpitCam ? 1650 : 12000;
    this.occlusionFilter!.frequency.setTargetAtTime(targetLpf, now, 0.07);
    const wallReverb = 0.06 + frame.wallProximity * 0.42 + (frame.cockpitCam ? 0.08 : 0);
    this.reverbSend!.gain.setTargetAtTime(wallReverb, now, 0.06);
  }

  /** Authentic exhaust backfire pop-bang on upshift / high-RPM lift-off! */
  public playBackfire(): void {
    this.unlock();
    if (!this.ctx || !this.vehicleBus) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(165 + Math.random() * 55, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.11);
    g.gain.setValueAtTime(0.24, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.connect(g);
    g.connect(this.vehicleBus);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  /** Metallic stone/gravel ping hitting the underbody when riding curbs or shoulders */
  public playGravelPing(): void {
    if (!this.ctx || !this.vehicleBus) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1800 + Math.random() * 1400, now);
    osc.frequency.exponentialRampToValueAtTime(600, now + 0.035);
    g.gain.setValueAtTime(0.07, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.04);
    osc.connect(g);
    g.connect(this.vehicleBus);
    osc.start(now);
    osc.stop(now + 0.045);
  }

  public stopEngine(): void {
    if (!this.runningEngine) return;
    this.runningEngine = false;
    try {
      this.oscIdle?.stop();
      this.oscLow?.stop();
      this.oscHigh?.stop();
      this.oscOverrun?.stop();
      this.noiseSrc?.stop();
    } catch {
      // Ignore
    }
    this.oscIdle = null;
    this.oscLow = null;
    this.oscHigh = null;
    this.oscOverrun = null;
    this.noiseSrc = null;
  }

  public playBeep(high = false): void {
    this.unlock();
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(high ? 880 : 440, now);
    g.gain.setValueAtTime(0.22, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + (high ? 0.28 : 0.16));
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.3);
  }

  public playNitro(): void {
    this.unlock();
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(740, now + 0.25);
    osc.frequency.exponentialRampToValueAtTime(320, now + 0.65);
    g.gain.setValueAtTime(0.18, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.7);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.72);
  }

  public playExitBoost(perfect: boolean): void {
    this.unlock();
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const notes = perfect ? [587.3, 880, 1174.6] : [523.2, 659.2];
    notes.forEach((freq, i) => {
      const osc = this.ctx!.createOscillator();
      const g = this.ctx!.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + i * 0.05);
      g.gain.setValueAtTime(0.16, now + i * 0.05);
      g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.05 + 0.22);
      osc.connect(g);
      g.connect(this.sfxGain!);
      osc.start(now + i * 0.05);
      osc.stop(now + i * 0.05 + 0.24);
    });
  }

  public playImpact(heavy: boolean): void {
    this.unlock();
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(heavy ? 120 : 185, now);
    osc.frequency.exponentialRampToValueAtTime(32, now + (heavy ? 0.25 : 0.12));
    g.gain.setValueAtTime(heavy ? 0.26 : 0.12, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + (heavy ? 0.26 : 0.13));
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.28);
  }

  public startBgm(): void {
    this.unlock();
    if (this.customAudioEl && this.customAudioUrl) {
      this.customAudioEl.play().catch(() => {});
      return;
    }
    if (!this.ctx || !this.bgmGain || this.bgmTimer !== null) return;
    const track = BGM_TRACKS[this.bgmTrackIndex] ?? BGM_TRACKS[0];
    const stepMs = (60 / track.bpm / 4) * 1000;
    this.bgmStep = 0;

    const tick = () => {
      if (!this.ctx || !this.bgmGain || this.bgmVolume <= 0.005) return;
      const now = this.ctx.currentTime;
      const s = this.bgmStep % 16;

      if (s % 4 === 0) {
        const kick = this.ctx.createOscillator();
        const kg = this.ctx.createGain();
        kick.type = 'sine';
        kick.frequency.setValueAtTime(140, now);
        kick.frequency.exponentialRampToValueAtTime(42, now + 0.09);
        kg.gain.setValueAtTime(0.42, now);
        kg.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
        kick.connect(kg);
        kg.connect(this.bgmGain);
        kick.start(now);
        kick.stop(now + 0.12);
      }

      const bassOctave = s % 2 === 0 ? -12 : 0;
      const bassShift = s < 8 ? 0 : s < 12 ? 5 : 7;
      const bassOsc = this.ctx.createOscillator();
      const bassGain = this.ctx.createGain();
      bassOsc.type = 'sawtooth';
      bassOsc.frequency.setValueAtTime(midiToFreq(track.rootMidi - 12 + bassShift + bassOctave), now);
      bassGain.gain.setValueAtTime(0.18, now);
      bassGain.gain.exponentialRampToValueAtTime(0.001, now + stepMs / 1000);
      bassOsc.connect(bassGain);
      bassGain.connect(this.bgmGain);
      bassOsc.start(now);
      bassOsc.stop(now + stepMs / 1000 + 0.02);

      const noteIdx = track.pattern[s] % track.scale.length;
      if (s % 2 === 0 || s === 15) {
        const lead = this.ctx.createOscillator();
        const lg = this.ctx.createGain();
        lead.type = 'square';
        lead.frequency.setValueAtTime(midiToFreq(track.rootMidi + 12 + track.scale[noteIdx]), now);
        lg.gain.setValueAtTime(0.11, now);
        lg.gain.exponentialRampToValueAtTime(0.001, now + (stepMs / 1000) * 1.6);
        lead.connect(lg);
        lg.connect(this.bgmGain);
        lead.start(now);
        lead.stop(now + (stepMs / 1000) * 1.7);
      }

      this.bgmStep++;
    };

    tick();
    this.bgmTimer = window.setInterval(tick, stepMs);
  }

  private stopSynthLoopOnly(): void {
    if (this.bgmTimer !== null) {
      clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
  }

  public stopBgm(): void {
    this.stopSynthLoopOnly();
    if (this.customAudioEl) this.customAudioEl.pause();
  }
}

export const audioSynth = new AudioSynth();
