// Gentle Web Audio API ambient sound synthesizer for Study Room Focus Sounds
class FocusSoundEngine {
  private ctx: AudioContext | null = null;
  private activeNode: AudioNode | null = null;
  private gain: GainNode | null = null;
  private current: string | null = null;

  toggle(name: string): string | null {
    if (this.current === name) {
      this.stop();
      return null;
    }
    this.stop();
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return name;
      if (!this.ctx) this.ctx = new AudioCtx();
      const ctx = this.ctx;
      const bufferSize = ctx.sampleRate * 2;
      const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const out = buffer.getChannelData(0);
      let lastOut = 0;
      for (let i = 0; i < bufferSize; i++) {
        const white = Math.random() * 2 - 1;
        if (name === "Brown noise" || name === "Fireplace") {
          out[i] = (lastOut + 0.02 * white) / 1.02;
          lastOut = out[i];
          out[i] *= 2.2;
        } else {
          out[i] = white * 0.25;
        }
      }
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;

      const filter = ctx.createBiquadFilter();
      filter.type = name === "Rain" ? "bandpass" : "lowpass";
      filter.frequency.value =
        name === "Rain" ? 900 : name === "Café" ? 550 : name === "Keyboard" ? 1800 : 320;

      const gain = ctx.createGain();
      gain.gain.value = 0.08;

      src.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      src.start();

      this.activeNode = src;
      this.gain = gain;
      this.current = name;
      return name;
    } catch {
      this.current = name;
      return name;
    }
  }

  stop() {
    if (this.activeNode) {
      try {
        (this.activeNode as AudioBufferSourceNode).stop();
      } catch {}
      this.activeNode.disconnect();
      this.activeNode = null;
    }
    if (this.gain) {
      this.gain.disconnect();
      this.gain = null;
    }
    this.current = null;
  }
}

export const focusSounds = new FocusSoundEngine();
