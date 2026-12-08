// Turn a recorded timeline (screencast JPEG frames + timed audio events) into a compressed MP4.
// Usage: node build-video.js <recordDir> <audioDir> <out.mp4> [--crf 27]
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const [recordDir, audioDir, outFile] = process.argv.slice(2);
const crfArg = process.argv.indexOf('--crf');
const crf = crfArg > 0 ? process.argv[crfArg + 1] : '27';
if (!recordDir || !audioDir || !outFile) {
  console.error('usage: node build-video.js <recordDir> <audioDir> <out.mp4> [--crf N]');
  process.exit(2);
}

const timeline = JSON.parse(fs.readFileSync(path.join(recordDir, 'timeline.json'), 'utf8'));
const frames = timeline.frames;
if (frames.length < 2) throw new Error('not enough frames');
const start = frames[0].t;
const end = Math.max(timeline.end, frames[frames.length - 1].t + 0.5);

const lines = [];
for (let i = 0; i < frames.length; i += 1) {
  const next = i + 1 < frames.length ? frames[i + 1].t : end;
  const dur = Math.max(0.001, next - frames[i].t);
  lines.push(`file '${path.join(recordDir, 'frames', frames[i].file)}'`);
  lines.push(`duration ${dur.toFixed(4)}`);
}
lines.push(`file '${path.join(recordDir, 'frames', frames[frames.length - 1].file)}'`);
const listFile = path.join(recordDir, 'frames.txt');
fs.writeFileSync(listFile, lines.join('\n'));

const SOUNDS = {
  ring: 'ring.wav',
  prompt: 'ivr_prompt.aiff',
  dtmf1: 'dtmf1.wav',
  dtmf2: 'dtmf2.wav',
  connect_sales: 'connecting.aiff',
  connect_support: 'connecting_support.aiff',
};
const audio = timeline.events.filter((e) => SOUNDS[e.name]);

const args = ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', listFile];
audio.forEach((e) => args.push('-i', path.join(audioDir, SOUNDS[e.name])));

const total = (end - start).toFixed(3);
const filters = [`[0:v]fps=30,scale=1920:1080:flags=lanczos,format=yuv420p[v]`];
if (audio.length) {
  const labels = audio.map((e, i) => {
    const ms = Math.max(0, Math.round((e.t - start) * 1000));
    filters.push(`[${i + 1}:a]aresample=48000,aformat=channel_layouts=stereo,adelay=${ms}|${ms}[a${i}]`);
    return `[a${i}]`;
  });
  filters.push(`${labels.join('')}amix=inputs=${audio.length}:normalize=0,apad,atrim=0:${total}[a]`);
}
args.push('-filter_complex', filters.join(';'), '-map', '[v]');
if (audio.length) args.push('-map', '[a]', '-c:a', 'aac', '-b:a', '96k');
args.push(
  '-c:v', 'libx264', '-preset', 'slow', '-crf', crf, '-tune', 'stillimage',
  '-x264-params', 'keyint=300:min-keyint=30',
  '-movflags', '+faststart', '-t', total, outFile,
);
execFileSync('ffmpeg', args, { stdio: 'inherit' });
const mb = (fs.statSync(outFile).size / 1048576).toFixed(1);
console.log(`${outFile}: ${total}s, ${frames.length} frames, ${audio.length} sounds, ${mb} MB`);
