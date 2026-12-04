import type { GoogleGenAI } from '@google/genai';

export interface OpenAiCompatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export async function* streamOpenAiCompatibleChat(params: {
  endpoint: string;
  apiKey: string;
  model: string;
  messages: OpenAiCompatMessage[];
  extraHeaders?: Record<string, string>;
  signal?: AbortSignal;
}): AsyncGenerator<string, void, unknown> {
  const resp = await fetch(params.endpoint, {
    method: 'POST',
    signal: params.signal,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${params.apiKey}`,
      ...(params.extraHeaders || {}),
    },
    body: JSON.stringify({
      model: params.model,
      messages: params.messages,
      stream: true,
      temperature: 0.7,
    }),
  });

  if (!resp.ok || !resp.body) {
    const errText = await resp.text().catch(() => '');
    const err = new Error(errText || `Upstream provider responded with ${resp.status}`) as Error & { status?: number };
    err.status = resp.status;
    throw err;
  }

  const reader = resp.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() || '';
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line.startsWith('data:')) continue;
      const payload = line.slice(5).trim();
      if (!payload || payload === '[DONE]') continue;
      try {
        const parsed = JSON.parse(payload) as {
          choices?: Array<{ delta?: { content?: string } }>;
        };
        const chunkText = parsed.choices?.[0]?.delta?.content;
        if (chunkText) yield chunkText;
      } catch {
        // Ignore keepalive chunks
      }
    }
  }
}

export async function generateHuggingFaceImage(params: {
  token: string;
  prompt: string;
  model?: string;
}): Promise<{ dataUrl: string; mimeType: string; model: string }> {
  const candidates = params.model
    ? [params.model]
    : ['black-forest-labs/FLUX.1-schnell', 'stabilityai/stable-diffusion-xl-base-1.0'];

  let lastStatus = 502;
  let lastMessage = 'Hugging Face inference failed.';

  for (const model of candidates) {
    const resp = await fetch(`https://router.huggingface.co/hf-inference/models/${model}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${params.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ inputs: params.prompt }),
    });

    if (resp.ok) {
      const contentType = resp.headers.get('content-type') || 'image/png';
      const buf = Buffer.from(await resp.arrayBuffer());
      return {
        dataUrl: `data:${contentType};base64,${buf.toString('base64')}`,
        mimeType: contentType,
        model,
      };
    }

    lastStatus = resp.status;
    const errText = await resp.text().catch(() => '');
    if (resp.status === 401 || resp.status === 403) {
      const authErr = new Error(
        'Hugging Face API token is invalid, expired, or lacks Inference permissions.'
      ) as Error & { status?: number; code?: string };
      authErr.status = resp.status;
      authErr.code = 'INVALID_PROVIDER_TOKEN';
      throw authErr;
    }
    if (resp.status === 429) {
      const rateErr = new Error(
        'Hugging Face free-tier rate limit reached. Please wait a moment before trying again.'
      ) as Error & { status?: number; code?: string };
      rateErr.status = 429;
      rateErr.code = 'RATE_LIMITED';
      throw rateErr;
    }
    lastMessage = errText || `Hugging Face model ${model} unavailable (${resp.status})`;
  }

  const err = new Error(lastMessage) as Error & { status?: number; code?: string };
  err.status = lastStatus;
  err.code = lastStatus === 404 || lastStatus === 410 ? 'MODEL_UNAVAILABLE' : 'PROVIDER_ERROR';
  throw err;
}

export async function generateGeminiPaidImage(params: {
  ai: GoogleGenAI;
  model: 'gemini-3.1-flash-lite-image' | 'gemini-nano-banana-2.1';
  prompt: string;
  aspectRatio: '1:1' | '16:9' | '9:16' | '4:3' | '3:4';
  imageSize?: '1K' | '2K';
  editImageBase64?: string;
  editImageMimeType?: string;
}): Promise<{ dataUrl: string; mimeType: string; text?: string; model: string }> {
  const parts: Array<{ text: string } | { inlineData: { data: string; mimeType: string } }> = [];
  if (params.editImageBase64 && params.editImageMimeType) {
    parts.push({ inlineData: { data: params.editImageBase64, mimeType: params.editImageMimeType } });
  }
  parts.push({ text: params.prompt });

  const response = await params.ai.models.generateContent({
    model: params.model,
    contents: { parts },
    config: {
      imageConfig: {
        aspectRatio: params.aspectRatio,
        ...(params.model === 'gemini-nano-banana-2.1' && params.imageSize ? { imageSize: params.imageSize } : {}),
      },
    },
  });

  let dataUrl = '';
  let mimeType = 'image/png';
  let text = '';

  for (const part of response.candidates?.[0]?.content?.parts ?? []) {
    if (part.inlineData?.data) {
      mimeType = part.inlineData.mimeType || 'image/png';
      dataUrl = `data:${mimeType};base64,${part.inlineData.data}`;
    } else if (part.text) {
      text += part.text;
    }
  }

  if (!dataUrl) {
    throw new Error('No image bytes returned by Gemini image model.');
  }
  return { dataUrl, mimeType, text: text.trim() || undefined, model: params.model };
}

export async function generateGeminiPaidVideo(params: {
  ai: GoogleGenAI;
  prompt: string;
  aspectRatio: '16:9' | '9:16';
  duration: string;
  resolution: '360p' | '720p' | '1080p';
  imageBase64?: string;
  imageMimeType?: string;
}): Promise<{ dataUrl: string; mimeType: string; model: string }> {
  const input:
    | string
    | Array<{ type: 'image'; mime_type: string; data: string } | { type: 'text'; text: string }> =
    params.imageBase64 && params.imageMimeType
      ? [
          { type: 'image', mime_type: params.imageMimeType, data: params.imageBase64 },
          { type: 'text', text: params.prompt || 'Animate this scene smoothly with natural cinematic motion.' },
        ]
      : params.prompt;

  const interaction = await params.ai.interactions.create(
    {
      model: 'gemini-omni-1.2-flash',
      input,
      background: false,
      store: false,
      stream: false,
      response_format: {
        type: 'video',
        aspect_ratio: params.aspectRatio,
        duration: params.duration,
        resolution: params.resolution,
      },
    } as Parameters<GoogleGenAI['interactions']['create']>[0],
    { timeout: 300_000 }
  );

  const outputVideo = (interaction as unknown as { output_video?: { data?: string; mime_type?: string } }).output_video;
  if (!outputVideo?.data) {
    throw new Error('Video generation finished without returning playable video bytes.');
  }
  const mimeType = outputVideo.mime_type || 'video/mp4';
  return {
    dataUrl: `data:${mimeType};base64,${outputVideo.data}`,
    mimeType,
    model: 'gemini-omni-1.2-flash',
  };
}

export async function generateGeminiPaidMusic(params: {
  ai: GoogleGenAI;
  model: 'lyria-3-clip-preview' | 'lyria-3-pro-preview';
  prompt: string;
  imageBase64?: string;
  imageMimeType?: string;
}): Promise<{ dataUrl: string; mimeType: string; lyrics?: string; model: string }> {
  const contents =
    params.imageBase64 && params.imageMimeType
      ? {
          parts: [
            { text: params.prompt },
            { inlineData: { data: params.imageBase64, mimeType: params.imageMimeType } },
          ],
        }
      : params.prompt;

  const stream = await params.ai.models.generateContentStream({
    model: params.model,
    contents,
  });

  const audioChunks: Buffer[] = [];
  let lyrics = '';
  let mimeType = 'audio/mpeg';

  for await (const chunk of stream) {
    const parts = chunk.candidates?.[0]?.content?.parts;
    if (!parts) continue;
    for (const part of parts) {
      if (part.inlineData?.data) {
        if (audioChunks.length === 0 && part.inlineData.mimeType) {
          mimeType = part.inlineData.mimeType;
        }
        audioChunks.push(Buffer.from(part.inlineData.data, 'base64'));
      }
      if (part.text) {
        lyrics += part.text;
      }
    }
  }

  if (audioChunks.length === 0) {
    throw new Error('Lyria completed without returning audio bytes.');
  }
  return {
    dataUrl: `data:${mimeType};base64,${Buffer.concat(audioChunks).toString('base64')}`,
    mimeType,
    lyrics: lyrics.trim() || undefined,
    model: params.model,
  };
}
