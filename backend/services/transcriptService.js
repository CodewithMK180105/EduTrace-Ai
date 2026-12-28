const axios = require('axios');

// In-memory cache for transcripts (Map: videoId -> transcript data)
const transcriptCache = new Map();
const CACHE_TTL = 24 * 60 * 60 * 1000; // 24 hours in milliseconds

/**
 * Extracts video ID from a YouTube URL
 * @param {string} url - YouTube URL
 * @returns {string|null} - Video ID or null
 */
const extractVideoId = value => {
  if (typeof value !== 'string') return null;
  if (/^[\w-]{11}$/.test(value)) return value;
  try {
    const url = new URL(value);
    const host = url.hostname.replace(/^(www\.|m\.)/, '');
    if (!['youtube.com', 'youtu.be'].includes(host)) return null;
    const id = host === 'youtu.be' ? url.pathname.slice(1) :
      url.searchParams.get('v') || url.pathname.match(/^\/(?:embed|shorts|live|v)\/([\w-]+)/)?.[1];
    return id && /^[\w-]{11}$/.test(id) ? id : null;
  } catch {
    return null;
  }
};

const getCachedTranscript = (videoId) => {
  const cached = transcriptCache.get(videoId);
  if (cached && Date.now() - cached.timestamp < CACHE_TTL) {
    console.log(`[TranscriptService] Using cached transcript for videoId: ${videoId}`);
    return cached.data;
  }
  if (cached) {
    console.log(`[TranscriptService] Cache expired for videoId: ${videoId}`);
    transcriptCache.delete(videoId);
  }
  return null;
};

/**
 * Stores transcript in cache
 * @param {string} videoId - YouTube video ID
 * @param {Object} transcriptData - Transcript data to cache
 */
const setCachedTranscript = (videoId, transcriptData) => {
  console.log(`[TranscriptService] Caching transcript for videoId: ${videoId}`);
  transcriptCache.set(videoId, {
    data: transcriptData,
    timestamp: Date.now()
  });
};

/**
 * Fetches the transcript for a given YouTube video
 * @param {string} url - YouTube video URL
 * @returns {Promise<Object>} - Transcript segments and raw text
 */
const fetchTranscript = async (url) => {
  try {
    const videoId = extractVideoId(url);
    if (!videoId) {
      throw new Error(`Invalid YouTube URL: ${url}`);
    }

    // Check cache first
    const cachedTranscript = getCachedTranscript(videoId);
    if (cachedTranscript) {
      return cachedTranscript;
    }

    console.log(`[TranscriptService] Fetching transcript for videoId: ${videoId} using SerpAPI`);
    
    const serpApiKey = process.env.EDUTRACE_SERPAPI_KEY;
    if (!serpApiKey) throw new Error('A new SerpApi key is required. Set EDUTRACE_SERPAPI_KEY in backend/.env.local.');
    const response = await axios.get('https://serpapi.com/search.json', {
      params: { engine: 'youtube_video_transcript', v: videoId, api_key: serpApiKey },
      timeout: 30000, maxRedirects: 0
    }).catch(err => {
      const status = err.response?.status;
      throw new Error(status === 401 || status === 403 ? 'Check the new SerpApi key.' :
        status === 429 ? 'SerpApi quota exceeded.' : 'Could not retrieve captions from SerpApi.');
    });
    let videoTitle = response.data?.video_info?.title;

    if (!response.data || !response.data.transcript) {
      throw new Error('No transcript available for this video');
    }

    const transcriptList = response.data.transcript;
    
    if (!Array.isArray(transcriptList) || transcriptList.length === 0) {
      throw new Error('Transcript returned empty.');
    }

    console.log(`[TranscriptService] Got ${transcriptList.length} segments from SerpAPI.`);

    let rawText = '';
    const segments = transcriptList.map((item, index) => {
      // Decode HTML entities commonly found in transcripts
      const text = (item.snippet || '')
        .replace(/&amp;/g, '&')
        .replace(/&#39;/g, "'")
        .replace(/&quot;/g, '"')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/\n/g, ' ')
        .trim();
        
      rawText += text + ' ';

      // Some caption tracks only supply starts. Keep the last cue as a
      // point in time when neither a duration nor a following cue exists.
      const start = Number(item.start_ms);
      const end = Number(item.end_ms);
      const next = Number(transcriptList[index + 1]?.start_ms);
      if (!Number.isFinite(start) || start < 0) throw new Error('Invalid caption timestamp.');
      const stop = end > start ? end : next > start ? next : start;

      return {
        text,
        startTime: start / 1000,
        endTime: stop / 1000
      };
    });

    // If no title from API, use first 50 chars of transcript as title
    if (!videoTitle && segments.length > 0) {
      videoTitle = segments[0].text.substring(0, 50) + (segments[0].text.length > 50 ? '...' : '');
      console.log('[TranscriptService] Using first segment as title:', videoTitle);
    }

    const transcriptData = {
      videoId,
      title: videoTitle || 'YouTube Video',
      raw: rawText.trim(),
      segments
    };

    // Cache the transcript before returning
    setCachedTranscript(videoId, transcriptData);
    
    return transcriptData;
  } catch (error) {
    console.error(`[TranscriptService] Error fetching transcript:`, error);
    throw new Error(`Could not fetch video transcript: ${error.message || 'Internal error'}`);
  }
};

/**
 * Parses a transcript string with timestamps [MM:SS] into segments
 * @param {string} rawText 
 * @returns {Array} - Array of segments
 */
const parseTranscriptSegments = (rawText) => {
  if (!rawText || typeof rawText !== 'string') return [];

  const lines = rawText.split('\n');
  const parsedSegments = [];

  lines.forEach(line => {
    // Match [MM:SS] or [HH:MM:SS] or [SS.SS]
    const match = line.match(/\[((\d{1,2}:)?\d{1,2}:\d{2})\]/);
    if (match) {
      const timeStr = match[1];
      const text = line.replace(match[0], '').trim();
      
      const parts = timeStr.split(':').map(Number);
      let seconds = 0;
      if (parts.length === 3) {
        seconds = parts[0] * 3600 + parts[1] * 60 + parts[2];
      } else if (parts.length === 2) {
        seconds = parts[0] * 60 + parts[1];
      }
      
      parsedSegments.push({
        startTime: seconds,
        text,
        endTime: seconds + 5 // Approximate end time
      });
    } else if (line.trim()) {
      if (parsedSegments.length > 0) {
        parsedSegments[parsedSegments.length - 1].text += ' ' + line.trim();
      } else {
        parsedSegments.push({ startTime: 0, text: line.trim(), endTime: 5 });
      }
    }
  });

  return parsedSegments;
};

module.exports = {
  extractVideoId,
  fetchTranscript,
  parseTranscriptSegments,
  getCachedTranscript,
  setCachedTranscript,
  clearTranscriptCache: () => transcriptCache.clear()
};

