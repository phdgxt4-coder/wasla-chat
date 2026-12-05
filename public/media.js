/* Wasla media preparation: compress locally before upload, with a safe original-file fallback. */
(function () {
  'use strict';

  function objectUrl(file) {
    return URL.createObjectURL(file);
  }

  function imageBitmap(file) {
    if (window.createImageBitmap) {
      return createImageBitmap(file, { imageOrientation: 'from-image' });
    }
    return new Promise(function (resolve, reject) {
      var im = new Image();
      var url = objectUrl(file);
      im.onload = function () { URL.revokeObjectURL(url); resolve(im); };
      im.onerror = function () { URL.revokeObjectURL(url); reject(new Error('bad_image')); };
      im.src = url;
    });
  }

  async function compressImage(file, options) {
    options = options || {};
    if (!file || !/^image\//i.test(file.type || '')) return file;
    var max = Number(options.maxDimension) || 1600;
    var limit = Number(options.maxBytes) || (1500 * 1024);
    var bmp;
    try { bmp = await imageBitmap(file); } catch (_) { return file; }
    var w = bmp.width || bmp.naturalWidth, h = bmp.height || bmp.naturalHeight;
    var scale = Math.min(1, max / Math.max(w, h));
    var canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(w * scale));
    canvas.height = Math.max(1, Math.round(h * scale));
    var ctx = canvas.getContext('2d', { alpha: false });
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    if (bmp.close) bmp.close();
    var best = null;
    for (var q = 0.84; q >= 0.42; q -= 0.1) {
      var blob = await new Promise(function (resolve) { canvas.toBlob(resolve, 'image/jpeg', q); });
      if (blob) best = blob;
      if (blob && blob.size <= limit) break;
    }
    canvas.width = canvas.height = 1;
    return best && best.size < file.size ? best : file;
  }

  function supportedVideoMime() {
    if (!window.MediaRecorder || !window.MediaRecorder.isTypeSupported) return '';
    var list = [
      'video/webm;codecs=vp9,opus',
      'video/webm;codecs=vp8,opus',
      'video/webm',
      'video/mp4;codecs=avc1.4d401f,mp4a.40.2',
      'video/mp4'
    ];
    for (var i = 0; i < list.length; i++) {
      if (MediaRecorder.isTypeSupported(list[i])) return list[i];
    }
    return '';
  }

  async function compressVideo(file, options) {
    options = options || {};
    if (!file || !/^video\//i.test(file.type || '')) return file;
    var mime = supportedVideoMime();
    if (!mime || !window.HTMLCanvasElement || !HTMLCanvasElement.prototype.captureStream) return file;
    var url = objectUrl(file);
    var video = document.createElement('video');
    video.preload = 'metadata'; video.playsInline = true; video.volume = 0;
    var canvas, ctx, raf, source, recorder, chunks = [];
    try {
      await new Promise(function (resolve, reject) {
        video.onloadedmetadata = resolve;
        video.onerror = function () { reject(new Error('bad_video')); };
        video.src = url; video.load();
      });
      var duration = Number(video.duration) || 0;
      // لو المتصفح قدر يقرا الفيديو (يعني بيتشغّل) وحجمه في الحدود ودقته مش أكبر من اللازم،
      // بنرفع الملف الأصلي زي ما هو. إعادة الترميز في المتصفح بتنزّل الدقة والجودة.
      var keepBytes = Number(options.maxBytes) || (40 * 1024 * 1024);
      var max = Number(options.maxDimension) || 1080;
      var longest = Math.max(video.videoWidth || 0, video.videoHeight || 0);
      if (file.size <= keepBytes && longest && longest <= max * 1.5) return file;
      var scale = Math.min(1, max / Math.max(video.videoWidth || max, video.videoHeight || max));
      var w = Math.max(2, Math.round((video.videoWidth || max) * scale));
      var h = Math.max(2, Math.round((video.videoHeight || max) * scale));
      w -= w % 2; h -= h % 2;
      canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h;
      ctx = canvas.getContext('2d', { alpha: false });
      var stream = canvas.captureStream(30);
      if (video.captureStream) {
        source = video.captureStream();
        source.getAudioTracks().forEach(function (track) { stream.addTrack(track); });
      }
      var bits = Math.max(2200000, Math.min(6000000, Math.round(w * h * 3.5)));
      recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: bits, audioBitsPerSecond: 128000 });
      recorder.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
      var done = new Promise(function (resolve, reject) {
        recorder.onstop = function () { resolve(new Blob(chunks, { type: mime })); };
        recorder.onerror = function () { reject(new Error('record_video')); };
      });
      var draw = function () {
        if (video.readyState >= 2) ctx.drawImage(video, 0, 0, w, h);
        if (options.onProgress && duration) options.onProgress(Math.min(99, Math.round((video.currentTime / duration) * 100)));
        if (!video.ended) raf = requestAnimationFrame(draw);
      };
      video.onended = function () { if (recorder.state !== 'inactive') recorder.stop(); };
      recorder.start(1000); draw();
      await video.play();
      var output = await Promise.race([
        done,
        new Promise(function (_, reject) { setTimeout(function () { reject(new Error('video_timeout')); }, Math.max(120000, (duration + 10) * 1000)); })
      ]);
      if (options.onProgress) options.onProgress(100);
      return output && output.size < file.size ? output : file;
    } catch (_) {
      try { if (recorder && recorder.state !== 'inactive') recorder.stop(); } catch (e) {}
      return file;
    } finally {
      cancelAnimationFrame(raf); URL.revokeObjectURL(url);
      if (source) source.getTracks().forEach(function (track) { track.stop(); });
      if (video.pause) video.pause();
    }
  }

  window.WaslaMedia = {
    compressImage: compressImage,
    compressVideo: compressVideo,
    prepareImage: compressImage,
    prepareVideo: compressVideo
  };
})();
