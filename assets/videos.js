// The how-to videos on the home page: one per data type, and one per advanced analysis.
//
// Every entry starts empty, which shows a "Video coming soon" frame. To add a video, fill in `src`:
//
//   src: 'videos/binary.mp4'                            a file in the site's videos/ folder (MP4 or WebM)
//   src: 'https://youtu.be/XXXXXXXXXXX'                 a YouTube video (loads only when the visitor presses play)
//   src: { en: 'videos/binary-en.mp4', tr: '...', ar: '...' }   one per site language; English is the fallback
//
// Optional:
//   poster:   a still image shown before playing, e.g. 'videos/binary.jpg' (1280 × 720)
//   captions: WebVTT subtitle files per language, e.g. { en: 'videos/binary-en.vtt', tr: 'videos/binary-tr.vtt' }
//   length:   shown on the card, e.g. '1:30'
//
// Keep each file under about 25 MB (GitHub refuses files over 100 MB): 1080p H.264 MP4 at a modest bitrate is plenty
// for screen recordings. The README has recording tips.
export const VIDEOS = {
  // Data types
  binary: { src: '', poster: '', captions: {}, length: '' },
  continuous: { src: '', poster: '', captions: {}, length: '' },
  proportion: { src: '', poster: '', captions: {}, length: '' },
  mean: { src: '', poster: '', captions: {}, length: '' },
  generic: { src: '', poster: '', captions: {}, length: '' },
  netbin: { src: '', poster: '', captions: {}, length: '' },
  netcont: { src: '', poster: '', captions: {}, length: '' },
  // Advanced analyses (the More analyses tab)
  subgroups: { src: '', poster: '', captions: {}, length: '' },
  metareg: { src: '', poster: '', captions: {}, length: '' },
  trimfill: { src: '', poster: '', captions: {}, length: '' },
  cumulative: { src: '', poster: '', captions: {}, length: '' },
  tsa: { src: '', poster: '', captions: {}, length: '' },
};
