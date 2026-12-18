// AxiRate™ Mobile PWA — Audio Player & Transcript Synchronizer
export class AxiRateAudioPlayer {
  constructor(options = {}) {
    this.onTimeUpdate = options.onTimeUpdate || (() => {});
    this.onEnd = options.onEnd || (() => {});
    
    this.isPlaying = false;
    this.currentTime = 0;
    this.duration = 185; // default 3m 05s
    this.playbackRate = 1.0;
    this.timer = null;
    this.rates = [1.0, 1.25, 1.5, 2.0];
    this.rateIndex = 0;
  }

  setDuration(seconds) {
    const sec = Number(seconds);
    this.duration = Math.max(1, !isNaN(sec) && isFinite(sec) ? sec : 1);
    this.currentTime = 0;
    this.updateUI();
  }

  play() {
    if (this.isPlaying) return;
    this.isPlaying = true;
    this.lastTick = Date.now();
    this.timer = setInterval(() => this.tick(), 100);
    this.updateUI();
  }

  pause() {
    if (!this.isPlaying) return;
    this.isPlaying = false;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.updateUI();
  }

  togglePlay() {
    if (this.isPlaying) this.pause();
    else this.play();
  }

  seek(fraction) {
    const frac = Number(fraction);
    const safeFrac = isNaN(frac) || !isFinite(frac) ? 0 : frac;
    this.currentTime = Math.max(0, Math.min(this.duration, safeFrac * this.duration));
    this.updateUI();
    this.onTimeUpdate(this.currentTime, this.duration);
  }

  skip(seconds) {
    const s = Number(seconds);
    const delta = isNaN(s) || !isFinite(s) ? 0 : s;
    this.currentTime = Math.max(0, Math.min(this.duration, this.currentTime + delta));
    this.updateUI();
    this.onTimeUpdate(this.currentTime, this.duration);
  }

  cycleSpeed() {
    this.rateIndex = (this.rateIndex + 1) % this.rates.length;
    this.playbackRate = this.rates[this.rateIndex];
    return this.playbackRate;
  }

  tick() {
    const now = Date.now();
    const dt = (now - this.lastTick) / 1000;
    this.lastTick = now;

    this.currentTime += dt * this.playbackRate;
    if (this.currentTime >= this.duration) {
      this.currentTime = this.duration;
      this.pause();
      this.onEnd();
    }
    this.updateUI();
    this.onTimeUpdate(this.currentTime, this.duration);
  }

  formatTime(sec) {
    const safeSec = Math.max(0, Number(sec) || 0);
    const m = Math.floor(safeSec / 60);
    const s = Math.floor(safeSec % 60);
    return `${m}:${String(s).padStart(2, '0')}`;
  }

  updateUI() {
    if (typeof document === 'undefined') return;
    const progressEl = document.getElementById('waveformProgress');
    const timeEl = document.getElementById('audioTimeDisplay');
    const playBtn = document.getElementById('btnPlayPause');
    
    if (progressEl) {
      const pct = this.duration > 0 ? (this.currentTime / this.duration) * 100 : 0;
      progressEl.style.width = `${pct}%`;
    }
    if (timeEl) {
      timeEl.textContent = `${this.formatTime(this.currentTime)} / ${this.formatTime(this.duration)}`;
    }
    if (playBtn) {
      const playIcon = playBtn.querySelector('.play-icon');
      const pauseIcon = playBtn.querySelector('.pause-icon');
      if (playIcon && pauseIcon) {
        playIcon.style.display = this.isPlaying ? 'none' : 'block';
        pauseIcon.style.display = this.isPlaying ? 'block' : 'none';
      }
    }
  }

  destroy() {
    this.pause();
    this.onTimeUpdate = () => {};
    this.onEnd = () => {};
  }

  getState() {
    return {
      isPlaying: this.isPlaying,
      currentTime: this.currentTime,
      duration: this.duration,
      playbackRate: this.playbackRate,
      rateIndex: this.rateIndex
    };
  }
}
