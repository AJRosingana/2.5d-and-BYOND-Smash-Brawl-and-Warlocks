// Lightweight Zero-Dependency Web Audio SFX Synthesizer for Warlock Platform Arena
// Crisp tactile Smash Bros hit-stop thuds, WC3 Warlock spells, springboards, wall slams, and lava ring-outs.

class WarlockArenaAudio {
  private ctx: AudioContext | null = null;
  private enabled = true;

  public isEnabled(): boolean {
    return this.enabled;
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  private getContext(): AudioContext | null {
    if (!this.enabled || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private playTone(
    freqStart: number,
    freqEnd: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    delay = 0
  ): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(24, freqEnd), now + duration);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  public playJump(isAirJump = false): void {
    if (isAirJump) {
      this.playTone(340, 680, 0.12, 'triangle', 0.11);
    } else {
      this.playTone(210, 460, 0.11, 'sine', 0.12);
    }
  }

  public playSpringboard(combo: number): void {
    const base = 300 + Math.min(6, combo) * 70;
    this.playTone(base, base * 2.1, 0.18, 'triangle', 0.14);
  }

  public playFireball(): void {
    this.playTone(420, 140, 0.14, 'sawtooth', 0.09);
    this.playTone(210, 95, 0.16, 'triangle', 0.08, 0.02);
  }

  public playRepulse(): void {
    this.playTone(180, 520, 0.12, 'sine', 0.13);
    this.playTone(520, 110, 0.18, 'triangle', 0.11, 0.04);
  }

  public playHook(): void {
    this.playTone(620, 290, 0.12, 'square', 0.07);
    this.playTone(310, 480, 0.09, 'triangle', 0.08, 0.05);
  }

  public playBlink(): void {
    this.playTone(760, 1320, 0.09, 'sine', 0.09);
    this.playTone(1320, 440, 0.11, 'triangle', 0.07, 0.04);
  }

  public playHit(heavy = false): void {
    this.playTone(heavy ? 150 : 210, 42, heavy ? 0.2 : 0.12, 'sawtooth', heavy ? 0.16 : 0.11);
    this.playTone(heavy ? 320 : 410, 90, 0.09, 'square', 0.08);
  }

  public playWallSlam(): void {
    this.playTone(130, 38, 0.18, 'square', 0.15);
    this.playTone(460, 180, 0.1, 'triangle', 0.09, 0.02);
  }

  public playStomp(): void {
    this.playTone(260, 62, 0.19, 'sawtooth', 0.16);
    this.playTone(540, 880, 0.12, 'triangle', 0.11, 0.05);
  }

  public playLavaSizzle(): void {
    this.playTone(290, 85, 0.22, 'sawtooth', 0.12);
    this.playTone(140, 52, 0.26, 'square', 0.1, 0.03);
  }

  public playRingOut(): void {
    this.playTone(420, 75, 0.36, 'sawtooth', 0.16);
    this.playTone(280, 44, 0.42, 'triangle', 0.15, 0.06);
  }

  public playRailSwitch(): void {
    this.playTone(520, 780, 0.1, 'triangle', 0.1);
    this.playTone(780, 1040, 0.12, 'sine', 0.09, 0.07);
  }

  public playRingShrinkWarning(): void {
    this.playTone(220, 165, 0.24, 'sawtooth', 0.1);
    this.playTone(195, 130, 0.28, 'sawtooth', 0.1, 0.16);
  }

  public playVictory(): void {
    this.playTone(440, 440, 0.14, 'triangle', 0.11, 0);
    this.playTone(554, 554, 0.14, 'triangle', 0.11, 0.11);
    this.playTone(659, 659, 0.16, 'triangle', 0.12, 0.22);
    this.playTone(880, 880, 0.32, 'sine', 0.13, 0.34);
  }
}

export const warlockAudio = new WarlockArenaAudio();
