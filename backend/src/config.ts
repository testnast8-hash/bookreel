import dotenv from 'dotenv';

dotenv.config();

export const config = {
  port: Number(process.env.PORT || 3001),
  geminiApiKey: (process.env.GEMINI_API_KEY || '').trim(),
  geminiModel: (process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite').trim(),
  ytdlpPath: (process.env.YTDLP_PATH || 'yt-dlp').trim(),
  maxVideoMb: Number(process.env.MAX_VIDEO_MB || 18),
  requestTimeoutMs: Number(process.env.REQUEST_TIMEOUT_MS || 90_000),
};
