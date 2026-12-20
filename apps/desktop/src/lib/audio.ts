import type { AudioInfo } from './desktop';

export function audioFileError(file: Pick<File, 'size' | 'name'>) {
  if (!file.size) return '文件为空，请重新选择。';
  if (file.size > 8 * 1024 * 1024) return '文件超过 8 MiB，请缩短音频或降低采样率。';
  if (file.size < 44) return '音频不完整，请选择 PCM16 WAV 文件。';
  return '';
}

export function usableVoice(audio: AudioInfo) {
  return (
    audio.sample_rate === 16000 &&
    audio.channels === 1 &&
    audio.bits_per_sample === 16 &&
    audio.frames > 0 &&
    audio.frames <= 16000 * 60 &&
    audio.frames % 320 === 0
  );
}

export function audioTime(value: string) {
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toLocaleString('zh-CN', { hour12: false }) : '时间未知';
}
