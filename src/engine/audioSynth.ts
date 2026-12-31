/**
 * Web Audio API procedural sound engine:
 * - Dynamic multi-gear engine note
 * - Drift tire screech (bandpass filtered noise)
 * - Nitro whoosh, countdown beeps, perfect exit chime, wall impact
 * - 8 original Eurobeat-style synth loops + custom user MP3 playback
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

class AudioSynth {
  private ctx: AudioContext | null = null;
  private sfxGain: GainNode | null = null;
  private bgmGain: GainNode | null = null;
  private engineOsc1: OscillatorNode | null = null;
  private engineOsc2: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;
  private screechGain: GainNode | null = null;
  private screechFilter: BiquadFilterNode | null = null;
  private bgmTimer: number | null = null;
  private bgmStep = 0;
  private bgmTrackIndex = 0;
  private sfxVolume = 0.7;
  private bgmVolume = 0.7;
  private runningEngine = false;
  private customAudioEl: HTMLAudioElement | null = null;
  private customAudioUrl: string | null = null;

  public unlock(): void {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = this.sfxVolume;
      this.sfxGain.connect(this.ctx.destination);

      this.bgmGain = this.ctx.createGain();
      this.bgmGain.gain.value = this.bgmVolume * 0.28;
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
    if (this.bgmGain) this.bgmGain.gain.value = this.bgmVolume * 0.28;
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
    if (this.customAudioUrl) {
      URL.revokeObjectURL(this.customAudioUrl);
    }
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

  public startEngine(): void {
    this.unlock();
    if (!this.ctx || !this.sfxGain || this.runningEngine) return;
    this.runningEngine = true;

    this.engineFilter = this.ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 320;

    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0.08;

    this.engineOsc1 = this.ctx.createOscillator();
    this.engineOsc1.type = 'sawtooth';
    this.engineOsc1.frequency.value = 75;

    this.engineOsc2 = this.ctx.createOscillator();
    this.engineOsc2.type = 'triangle';
    this.engineOsc2.frequency.value = 150;

    this.engineOsc1.connect(this.engineFilter);
    this.engineOsc2.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain);
    this.engineGain.connect(this.sfxGain);

    this.engineOsc1.start();
    this.engineOsc2.start();

    // Tire screech noise generator
    const bufferSize = this.ctx.sampleRate * 1.5;
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;

    this.screechFilter = this.ctx.createBiquadFilter();
    this.screechFilter.type = 'bandpass';
    this.screechFilter.frequency.value = 1450;
    this.screechFilter.Q.value = 6.5;

    this.screechGain = this.ctx.createGain();
    this.screechGain.gain.value = 0;

    noise.connect(this.screechFilter);
    this.screechFilter.connect(this.screechGain);
    this.screechGain.connect(this.sfxGain);
    noise.start();
    (this.screechGain as unknown as { _noiseSrc: AudioBufferSourceNode })._noiseSrc = noise;
  }

  public updateEngine(rpmRatio: number, speedKmh: number, driftIntensity: number, isNitro: boolean): void {
    if (!this.ctx || !this.runningEngine || !this.engineOsc1 || !this.engineOsc2 || !this.engineFilter || !this.engineGain) {
      return;
    }
    const now = this.ctx.currentTime;
    const baseFreq = 62 + rpmRatio * 135 + (isNitro ? 35 : 0);
    this.engineOsc1.frequency.setTargetAtTime(baseFreq, now, 0.04);
    this.engineOsc2.frequency.setTargetAtTime(baseFreq * 1.98, now, 0.04);
    this.engineFilter.frequency.setTargetAtTime(280 + rpmRatio * 950 + (isNitro ? 550 : 0), now, 0.05);
    this.engineGain.gain.setTargetAtTime(0.065 + (speedKmh / 220) * 0.075, now, 0.05);

    if (this.screechGain && this.screechFilter) {
      const targetScreech = speedKmh > 35 ? Math.min(0.11, driftIntensity * 0.11) : 0;
      this.screechGain.gain.setTargetAtTime(targetScreech, now, 0.05);
      this.screechFilter.frequency.setTargetAtTime(1250 + driftIntensity * 650, now, 0.06);
    }
  }

  public stopEngine(): void {
    if (!this.runningEngine) return;
    this.runningEngine = false;
    try {
      this.engineOsc1?.stop();
      this.engineOsc2?.stop();
      const ns = (this.screechGain as unknown as { _noiseSrc?: AudioBufferSourceNode })?._noiseSrc;
      ns?.stop();
    } catch {
      // Ignore already stopped
    }
    this.engineOsc1 = null;
    this.engineOsc2 = null;
    this.engineFilter = null;
    this.engineGain = null;
    this.screechGain = null;
    this.screechFilter = null;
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
    const stepMs = (60 / track.bpm / 4) * 1000; // 16th-note pulse
    this.bgmStep = 0;

    const tick = () => {
      if (!this.ctx || !this.bgmGain || this.bgmVolume <= 0.005) return;
      const now = this.ctx.currentTime;
      const s = this.bgmStep % 16;

      // Eurobeat four-on-the-floor kick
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

      // Octave off-beat synth bass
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

      // Lead synth brass riff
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
    if (this.customAudioEl) {
      this.customAudioEl.pause();
    }
  }
}

export const audioSynth = new AudioSynth();
