/* ==========================================================================
   PiezoAudio — tiny single-speaker LCD handheld synth (Web Audio API)

   Everything is synthesised live: raw square-wave blips and a little
   filtered noise for eggshell cracks. No audio files, no external assets.
   ========================================================================== */

(function () {
  "use strict";

  var NOTE = {
    G3: 196.0,
    A3: 220.0,
    B3: 246.94,
    C4: 261.63,
    D4: 293.66,
    E4: 329.63,
    F4: 349.23,
    G4: 392.0,
    A4: 440.0,
    B4: 493.88,
    C5: 523.25,
    D5: 587.33,
    E5: 659.25,
    F5: 698.46,
    G5: 783.99,
    A5: 880.0,
    B5: 987.77,
    C6: 1046.5,
    D6: 1174.66,
    E6: 1318.51,
    G6: 1567.98,
    A6: 1760.0
  };

  function PiezoAudio() {
    this.ctx = null;
    this.master = null;
    this.noiseBuffer = null;
    this.muted = false;
    this.volume = 0.34;
  }

  PiezoAudio.prototype.unlock = function () {
    if (!this.ctx) {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try {
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.master.gain.value = this.muted ? 0 : this.volume;
        this.master.connect(this.ctx.destination);
      } catch (err) {
        this.ctx = null;
        this.master = null;
        return;
      }
    }
    if (this.ctx.state === "suspended") {
      var p = this.ctx.resume();
      if (p && typeof p.catch === "function") p.catch(function () {});
    }
  };

  PiezoAudio.prototype.setMuted = function (muted) {
    this.muted = !!muted;
    if (this.master && this.ctx) {
      var t = this.ctx.currentTime;
      this.master.gain.cancelScheduledValues(t);
      this.master.gain.setTargetAtTime(this.muted ? 0 : this.volume, t, 0.012);
    }
  };

  PiezoAudio.prototype._tone = function (freq, delay, dur, gain, opts) {
    if (!this.ctx || this.muted) return;
    opts = opts || {};
    var ctx = this.ctx;
    var t0 = ctx.currentTime + (delay || 0);
    var osc = ctx.createOscillator();
    var g = ctx.createGain();
    osc.type = opts.type || "square";
    osc.frequency.setValueAtTime(Math.max(20, freq), t0);
    if (opts.slideTo) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.slideTo), t0 + dur);
    }
    var peak = Math.max(0.0003, gain == null ? 0.06 : gain);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(peak, t0 + Math.min(0.006, dur * 0.25));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g);
    g.connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.03);
  };

  PiezoAudio.prototype._noise = function (delay, dur, gain) {
    if (!this.ctx || this.muted) return;
    var ctx = this.ctx;
    if (!this.noiseBuffer) {
      var len = Math.floor(ctx.sampleRate * 0.35);
      this.noiseBuffer = ctx.createBuffer(1, len, ctx.sampleRate);
      var data = this.noiseBuffer.getChannelData(0);
      var seed = 0x2f6e2b1;
      for (var i = 0; i < len; i++) {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        data[i] = (seed / 4294967296) * 2 - 1;
      }
    }
    var t0 = ctx.currentTime + (delay || 0);
    var src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    var filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(1900, t0);
    filter.Q.setValueAtTime(0.9, t0);
    var g = ctx.createGain();
    var peak = Math.max(0.0003, gain == null ? 0.035 : gain);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(peak, t0 + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.master);
    src.start(t0);
    src.stop(t0 + dur + 0.02);
  };

  PiezoAudio.prototype._seq = function (notes, step, dur, gain, opts) {
    for (var i = 0; i < notes.length; i++) {
      this._tone(notes[i], i * step, dur, gain, opts);
    }
  };

  /* ---- UI / hardware clicks ------------------------------------------- */

  PiezoAudio.prototype.click = function () {
    this._tone(620, 0, 0.025, 0.032, { slideTo: 430 });
  };

  PiezoAudio.prototype.mode = function () {
    this._seq([NOTE.E5, NOTE.A5], 0.055, 0.06, 0.055);
  };

  PiezoAudio.prototype.move = function () {
    this._tone(230, 0, 0.03, 0.042, { slideTo: 140 });
  };

  /* ---- Game events ----------------------------------------------------- */

  PiezoAudio.prototype.start = function () {
    var self = this;
    this._seq([NOTE.C5, NOTE.E5, NOTE.G5, NOTE.C6], 0.075, 0.085, 0.06);
    this._tone(NOTE.E6, 0.3, 0.17, 0.06);
    if (this.ctx && !this.muted) {
      // A tiny mechanical relay tick before the jingle, like a real LCD game waking up.
      self._noise(0, 0.018, 0.02);
    }
  };

  PiezoAudio.prototype.go = function () {
    this._seq([NOTE.G5, NOTE.C6], 0.07, 0.12, 0.07);
  };

  PiezoAudio.prototype.readyTick = function () {
    this._tone(NOTE.D5, 0, 0.065, 0.05);
  };

  PiezoAudio.prototype.lay = function () {
    this._tone(NOTE.B5, 0, 0.03, 0.026);
    this._tone(NOTE.E6, 0.036, 0.032, 0.024);
  };

  PiezoAudio.prototype.rollTick = function () {
    this._tone(NOTE.G6, 0, 0.013, 0.013);
  };

  PiezoAudio.prototype.catch = function () {
    this._seq([NOTE.E6, NOTE.A6], 0.052, 0.062, 0.068);
    this._noise(0.0, 0.022, 0.016);
  };

  PiezoAudio.prototype.miss = function () {
    this._noise(0, 0.075, 0.055);
    this._tone(230, 0.015, 0.25, 0.085, { slideTo: 104 });
    this._tone(82, 0.2, 0.15, 0.05, { type: "triangle" });
  };

  PiezoAudio.prototype.halfMiss = function () {
    this._noise(0, 0.055, 0.036);
    this._seq([NOTE.E4, NOTE.B3], 0.075, 0.085, 0.058);
    this._tone(NOTE.E4, 0.19, 0.1, 0.034, { slideTo: NOTE.B3 });
  };

  PiezoAudio.prototype.milestone = function () {
    this._seq([NOTE.G5, NOTE.B5, NOTE.D6, NOTE.G6], 0.062, 0.085, 0.06);
  };

  PiezoAudio.prototype.penaltyClear = function () {
    this._seq([NOTE.E5, NOTE.G5, NOTE.C6, NOTE.E6, NOTE.G6], 0.058, 0.09, 0.062);
  };

  PiezoAudio.prototype.rollover = function () {
    this._seq([NOTE.C6, NOTE.D6, NOTE.E6, NOTE.G6, NOTE.A6], 0.06, 0.1, 0.058);
    this._tone(NOTE.C6, 0.33, 0.22, 0.05);
    this._tone(NOTE.G6, 0.33, 0.22, 0.05);
  };

  PiezoAudio.prototype.hareIn = function () {
    this._seq([NOTE.G6, NOTE.E6, NOTE.A6], 0.055, 0.06, 0.044);
  };

  PiezoAudio.prototype.hareOut = function () {
    this._seq([NOTE.A5, NOTE.E5], 0.06, 0.07, 0.032);
  };

  PiezoAudio.prototype.gameOver = function () {
    this._seq([NOTE.A4, NOTE.F4, NOTE.D4, NOTE.B3, NOTE.G3], 0.145, 0.16, 0.068);
    this._tone(110, 0.74, 0.38, 0.06, { type: "triangle" });
    this._tone(NOTE.G3, 0.74, 0.36, 0.04);
  };

  PiezoAudio.prototype.newRecord = function () {
    this._seq([NOTE.C5, NOTE.E5, NOTE.G5, NOTE.C6, NOTE.E6, NOTE.G6], 0.072, 0.09, 0.058);
    this._tone(NOTE.C6, 0.45, 0.25, 0.045);
    this._tone(NOTE.E6, 0.45, 0.25, 0.04);
  };

  /* Soft one-note blips for the clock-mode auto demo */
  PiezoAudio.prototype.softCatch = function () {
    this._tone(NOTE.C6, 0, 0.045, 0.022);
  };

  PiezoAudio.prototype.softMiss = function () {
    this._noise(0, 0.035, 0.018);
    this._tone(196, 0, 0.085, 0.024, { slideTo: 146 });
  };

  window.PiezoAudio = PiezoAudio;
})();
