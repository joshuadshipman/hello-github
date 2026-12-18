// AxiRate™ Mobile PWA — Field Voice Capture & Ingestion
export class AxiRateCaptureManager {
  constructor(options = {}) {
    this.onRecordingComplete = options.onRecordingComplete || (() => {});
    this.isRecording = false;
    this.recordDuration = 0;
    this.timer = null;
    this.mediaRecorder = null;
    this.audioChunks = [];
  }

  async startRecording() {
    this.isRecording = true;
    this.recordDuration = 0;
    this.audioChunks = [];

    // Attempt real browser MediaRecorder
    if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        this.mediaRecorder = new MediaRecorder(stream);
        this.mediaRecorder.ondataavailable = (e) => {
          if (e.data.size > 0) this.audioChunks.push(e.data);
        };
        this.mediaRecorder.start();
      } catch (err) {
        console.warn('Microphone permission not granted or unsupported; running in simulated field record mode', err);
      }
    }

    this.timer = setInterval(() => {
      this.recordDuration++;
      this.updateTimerUI();
    }, 1000);
    this.updateTimerUI();
  }

  stopRecording() {
    if (!this.isRecording) return;
    this.isRecording = false;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;

    if (this.mediaRecorder && this.mediaRecorder.state !== 'inactive') {
      this.mediaRecorder.stop();
      this.mediaRecorder.stream.getTracks().forEach(t => t.stop());
    }

    const recordedSeconds = this.recordDuration;
    this.onRecordingComplete({
      duration: recordedSeconds,
      blob: this.audioChunks.length ? new Blob(this.audioChunks, { type: 'audio/webm' }) : null,
      source: 'microphone'
    });
  }

  updateTimerUI() {
    const timerEl = document.getElementById('recordTimer');
    const m = Math.floor(this.recordDuration / 60);
    const s = Math.floor(this.recordDuration % 60);
    if (timerEl) {
      timerEl.textContent = `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    }
  }
}
