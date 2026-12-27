import { VehicleSpec, VehicleTelemetry } from '../types/game';

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engineOsc1: OscillatorNode | null = null;
  private engineOsc2: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;

  private tireGain: GainNode | null = null;
  private tireFilter: BiquadFilterNode | null = null;

  private windGain: GainNode | null = null;

  private muted = false;
  private masterVolume = 0.7;
  private lastGear = 1;
  private started = false;

  public unlock(): void {
    if (this.started) {
      if (this.ctx?.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : this.masterVolume;
    this.masterGain.connect(this.ctx.destination);

    // Engine synthesizer
    this.engineFilter = this.ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 320;

    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0.0;

    this.engineOsc1 = this.ctx.createOscillator();
    this.engineOsc1.type = 'sawtooth';
    this.engineOsc1.frequency.value = 60;

    this.engineOsc2 = this.ctx.createOscillator();
    this.engineOsc2.type = 'triangle';
    this.engineOsc2.frequency.value = 120;

    this.engineOsc1.connect(this.engineFilter);
    this.engineOsc2.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain);
    this.engineGain.connect(this.masterGain);

    this.engineOsc1.start();
    this.engineOsc2.start();

    // Shared noise buffer for tire screech & ambient wind
    const bufferSize = this.ctx.sampleRate * 2;
    const noiseBuffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    // Tire screech
    const tireSrc = this.ctx.createBufferSource();
    tireSrc.buffer = noiseBuffer;
    tireSrc.loop = true;
    this.tireFilter = this.ctx.createBiquadFilter();
    this.tireFilter.type = 'bandpass';
    this.tireFilter.frequency.value = 1150;
    this.tireFilter.Q.value = 4.5;
    this.tireGain = this.ctx.createGain();
    this.tireGain.gain.value = 0;
    tireSrc.connect(this.tireFilter);
    this.tireFilter.connect(this.tireGain);
    this.tireGain.connect(this.masterGain);
    tireSrc.start();

    // Ambient wind / road rush
    const windSrc = this.ctx.createBufferSource();
    windSrc.buffer = noiseBuffer;
    windSrc.loop = true;
    const windFilter = this.ctx.createBiquadFilter();
    windFilter.type = 'lowpass';
    windFilter.frequency.value = 420;
    this.windGain = this.ctx.createGain();
    this.windGain.gain.value = 0.02;
    windSrc.connect(windFilter);
    windFilter.connect(this.windGain);
    this.windGain.connect(this.masterGain);
    windSrc.start();

    this.started = true;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : this.masterVolume, this.ctx.currentTime, 0.04);
    }
  }

  public setVolume(vol: number): void {
    this.masterVolume = vol;
    if (this.masterGain && this.ctx && !this.muted) {
      this.masterGain.gain.setTargetAtTime(vol, this.ctx.currentTime, 0.04);
    }
  }

  public update(spec: VehicleSpec, telemetry: VehicleTelemetry, isPlaying: boolean): void {
    if (!this.started || !this.ctx || !this.engineOsc1 || !this.engineOsc2 || !this.engineGain || !this.engineFilter) {
      return;
    }

    const now = this.ctx.currentTime;
    if (!isPlaying) {
      this.engineGain.gain.setTargetAtTime(0, now, 0.08);
      this.tireGain?.gain.setTargetAtTime(0, now, 0.08);
      this.windGain?.gain.setTargetAtTime(0, now, 0.08);
      return;
    }

    const rpmNorm = Math.min(1, Math.max(0, telemetry.rpm / Math.max(1, spec.maxRpm)));

    // Vehicle-specific pitch & waveform character
    let baseFreq = 45;
    let maxFreq = 180;
    let vol = 0.12;
    let filterMax = 1200;

    switch (spec.engineType) {
      case 'f1':
        this.engineOsc1.type = 'sawtooth';
        this.engineOsc2.type = 'sawtooth';
        baseFreq = 95;
        maxFreq = 440;
        vol = 0.14;
        filterMax = 2600;
        break;
      case 'sedan':
        this.engineOsc1.type = 'triangle';
        this.engineOsc2.type = 'sawtooth';
        baseFreq = 44;
        maxFreq = 165;
        vol = 0.11;
        filterMax = 950;
        break;
      case 'suv':
        this.engineOsc1.type = 'sawtooth';
        this.engineOsc2.type = 'triangle';
        baseFreq = 36;
        maxFreq = 135;
        vol = 0.13;
        filterMax = 780;
        break;
      case 'thumper':
        this.engineOsc1.type = 'square';
        this.engineOsc2.type = 'triangle';
        baseFreq = 24;
        maxFreq = 92;
        vol = 0.11;
        filterMax = 540;
        break;
      case 'tractor':
        this.engineOsc1.type = 'sawtooth';
        this.engineOsc2.type = 'square';
        baseFreq = 18;
        maxFreq = 62;
        vol = 0.12;
        filterMax = 420;
        break;
      case 'bicycle':
        this.engineOsc1.type = 'sine';
        this.engineOsc2.type = 'triangle';
        baseFreq = 60;
        maxFreq = 120;
        vol = telemetry.speedKmh > 2 ? 0.025 : 0.0;
        filterMax = 350;
        break;
    }

    const freq = baseFreq + (maxFreq - baseFreq) * rpmNorm;
    this.engineOsc1.frequency.setTargetAtTime(freq, now, 0.03);
    this.engineOsc2.frequency.setTargetAtTime(freq * (spec.engineType === 'f1' ? 1.5 : 2.0), now, 0.03);
    this.engineFilter.frequency.setTargetAtTime(180 + filterMax * (0.25 + rpmNorm * 0.75 + telemetry.throttle * 0.3), now, 0.04);
    this.engineGain.gain.setTargetAtTime(vol * (0.55 + telemetry.throttle * 0.45), now, 0.05);

    // Gear shift transient
    if (telemetry.gear !== this.lastGear && telemetry.gear > 0 && spec.engineType !== 'bicycle') {
      this.playGearShift();
    }
    this.lastGear = telemetry.gear;

    // Tire screech on drift or hard braking
    const skidLevel = telemetry.isDrifting ? 0.11 : telemetry.absActive ? 0.06 : 0;
    this.tireGain?.gain.setTargetAtTime(skidLevel, now, 0.05);

    // Wind noise scales with speed
    const windLevel = Math.min(0.14, (telemetry.speedKmh / 280) * 0.12 + 0.012);
    this.windGain?.gain.setTargetAtTime(windLevel, now, 0.08);
  }

  public playCountdownBeep(isGo: boolean): void {
    if (this.muted || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(isGo ? 880 : 440, now);
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (isGo ? 0.35 : 0.14));
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + (isGo ? 0.36 : 0.15));
  }

  private playGearShift(): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(55, now + 0.07);
    gain.gain.setValueAtTime(0.09, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.09);
  }
}
