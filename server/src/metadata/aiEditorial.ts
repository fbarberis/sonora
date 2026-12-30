import { getDb, getSetting } from '../db/index.js';

export interface AiProviderInfo {
  id: string;
  label: string;
  isFree: boolean;
  needsKey: boolean;
  defaultModel: string;
  models: string[];
  keyUrl?: string;
  docsNote: string;
}

export const AI_PROVIDERS: AiProviderInfo[] = [
  {
    id: 'ollama',
    label: 'Ollama (Local — $0)',
    isFree: true,
    needsKey: false,
    defaultModel: 'qwen3.5:9b',
    models: ['qwen3.5:9b', 'gemma4:12b', 'qwen3:8b', 'llama3.1:8b', 'qwen3:4b', 'gemma3:4b', 'llama3.2:3b', 'qwen2.5:1.5b'],
    keyUrl: 'https://ollama.com/download',
    docsNote: '100% offline en tu equipo. Modelos 1.5B–4B corren en CPU / RPi 5 (8 GB) / GPU 4 GB; 8B–12B recomendados con 8–12 GB VRAM.',
  },
  {
    id: 'freellm',
    label: 'FreeLLMAPI (Gateway — $0)',
    isFree: true,
    needsKey: false,
    defaultModel: 'auto',
    models: ['auto'],
    docsNote: 'Gateway local OpenAI-compatible en http://127.0.0.1:31415/v1.',
  },
  {
    id: 'gemini',
    label: 'Google Gemini',
    isFree: false,
    needsKey: true,
    defaultModel: 'gemini-2.5-flash',
    models: ['gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-2.0-flash'],
    keyUrl: 'https://aistudio.google.com/apikey',
    docsNote: 'Excelente calidad/costo para reseñas editoriales en español (tiene tier gratuito).',
  },
  {
    id: 'openai',
    label: 'OpenAI GPT',
    isFree: false,
    needsKey: true,
    defaultModel: 'gpt-4o-mini',
    models: ['gpt-4o-mini', 'gpt-4.1-mini', 'gpt-4o'],
    keyUrl: 'https://platform.openai.com/api-keys',
    docsNote: 'API oficial de OpenAI (pago por uso).',
  },
  {
    id: 'grok',
    label: 'xAI Grok',
    isFree: false,
    needsKey: true,
    defaultModel: 'grok-3-mini',
    models: ['grok-3-mini', 'grok-3'],
    keyUrl: 'https://console.x.ai',
    docsNote: 'API oficial de xAI (OpenAI-compatible).',
  },
  {
    id: 'anthropic',
    label: 'Anthropic Claude',
    isFree: false,
    needsKey: true,
    defaultModel: 'claude-3-5-haiku-latest',
    models: ['claude-3-5-haiku-latest', 'claude-sonnet-4-0'],
    keyUrl: 'https://console.anthropic.com/settings/keys',
    docsNote: 'Redacción editorial sobresaliente (pago por uso).',
  },
  {
    id: 'custom',
    label: 'Custom OpenAI-Compatible (OpenRouter / Groq / DeepSeek)',
    isFree: false,
    needsKey: true,
    defaultModel: 'openai/gpt-4o-mini',
    models: [],
    keyUrl: 'https://openrouter.ai/keys',
    docsNote: 'Cualquier endpoint /v1/chat/completions (OpenRouter, Groq, DeepSeek, LM Studio).',
  },
  {
    id: 'off',
    label: 'Desactivado',
    isFree: true,
    needsKey: false,
    defaultModel: '',
    models: [],
    docsNote: 'Solo usa Wikipedia y MusicBrainz para metadata editorial.',
  },
];

function getActiveModel(provider: string): string {
  const configured = getSetting('ai_model', '').trim();
  if (configured) return configured;
  if (provider === 'ollama') return getSetting('ollama_model', 'qwen3.5:9b') || 'qwen3.5:9b';
  const info = AI_PROVIDERS.find((p) => p.id === provider);
  return info?.defaultModel || '';
}

export async function callLlm(
  prompt: string,
  opts?: { maxTokens?: number; temperature?: number; timeoutMs?: number }
): Promise<{ text: string; source: string }> {
  const provider = getSetting('ai_provider', 'ollama');
  if (provider === 'off') {
    throw new Error('La IA editorial está desactivada en Settings.');
  }
  const model = getActiveModel(provider);
  const apiKey = getSetting('ai_api_key', '').trim();
  const temperature = opts?.temperature ?? 0.6;
  const maxTokens = opts?.maxTokens;

  if (provider === 'ollama') {
    const baseUrl = getSetting('ollama_url', 'http://127.0.0.1:11434').replace(/\/$/, '');
    const ollamaTimeout = opts?.timeoutMs ?? (Number(getSetting('ollama_timeout_ms', '180000')) || 180000);
    const res = await fetch(`${baseUrl}/api/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        prompt,
        stream: false,
        options: { temperature, num_predict: maxTokens ?? 300 },
      }),
      signal: AbortSignal.timeout(ollamaTimeout),
    });
    if (!res.ok) throw new Error(`Ollama error ${res.status}`);
    const data = (await res.json()) as any;
    const text = String(data?.response || '').trim();
    if (!text) throw new Error('Ollama devolvió una respuesta vacía.');
    return { text, source: `Ollama (${model})` };
  }

  if (provider === 'gemini') {
    if (!apiKey) throw new Error('Falta configurar la API Key de Google Gemini.');
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            temperature,
            ...(maxTokens ? { maxOutputTokens: maxTokens } : {}),
          },
        }),
        signal: AbortSignal.timeout(opts?.timeoutMs ?? 30000),
      }
    );
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`Gemini error ${res.status}: ${errText.slice(0, 160)}`);
    }
    const data = (await res.json()) as any;
    const text = String(data?.candidates?.[0]?.content?.parts?.[0]?.text || '').trim();
    if (!text) throw new Error('Gemini devolvió una respuesta vacía.');
    return { text, source: `Google Gemini (${model})` };
  }

  if (provider === 'anthropic') {
    if (!apiKey) throw new Error('Falta configurar la API Key de Anthropic.');
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model,
        max_tokens: maxTokens ?? 400,
        temperature,
        messages: [{ role: 'user', content: prompt }],
      }),
      signal: AbortSignal.timeout(opts?.timeoutMs ?? 30000),
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`Anthropic error ${res.status}: ${errText.slice(0, 160)}`);
    }
    const data = (await res.json()) as any;
    const text = String(data?.content?.[0]?.text || '').trim();
    if (!text) throw new Error('Anthropic devolvió una respuesta vacía.');
    return { text, source: `Claude (${model})` };
  }

  // OpenAI-compatible providers: freellm, openai, grok, custom
  let baseUrl = '';
  let authKey = apiKey;
  let label = provider;
  if (provider === 'freellm') {
    baseUrl = getSetting('freellm_url', 'http://127.0.0.1:31415/v1').replace(/\/$/, '');
    authKey = getSetting('freellm_key', '') || apiKey;
    label = 'FreeLLMAPI';
  } else if (provider === 'openai') {
    baseUrl = 'https://api.openai.com/v1';
    label = 'OpenAI GPT';
    if (!authKey) throw new Error('Falta configurar la API Key de OpenAI.');
  } else if (provider === 'grok') {
    baseUrl = 'https://api.x.ai/v1';
    label = 'xAI Grok';
    if (!authKey) throw new Error('Falta configurar la API Key de xAI Grok.');
  } else {
    baseUrl = getSetting('ai_custom_url', 'https://openrouter.ai/api/v1').replace(/\/$/, '');
    label = 'Custom LLM';
  }

  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(authKey ? { Authorization: `Bearer ${authKey}` } : {}),
    },
    body: JSON.stringify({
      model: model || 'auto',
      messages: [{ role: 'user', content: prompt }],
      temperature,
      ...(maxTokens ? { max_tokens: maxTokens } : {}),
    }),
    signal: AbortSignal.timeout(opts?.timeoutMs ?? 45000),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`${label} error ${res.status}: ${errText.slice(0, 160)}`);
  }
  const data = (await res.json()) as any;
  const text = String(data?.choices?.[0]?.message?.content || '').trim();
  if (!text) throw new Error(`${label} devolvió una respuesta vacía.`);
  return { text, source: `${label} (${model || 'auto'})` };
}

export async function testLlmConnection() {
  const provider = getSetting('ai_provider', 'ollama');
  const model = getActiveModel(provider);
  const start = Date.now();
  try {
    const res = await callLlm('Respondé únicamente con: OK Sonora conectado.');
    return { ok: true, provider, model, source: res.source, latencyMs: Date.now() - start, reply: res.text.slice(0, 120) };
  } catch (err: any) {
    return { ok: false, provider, model, latencyMs: Date.now() - start, error: err?.message || String(err) };
  }
}

export async function generateAlbumEditorialReview(albumId: number): Promise<{ review: string; source: string } | null> {
  const db = getDb();
  const album = db
    .prepare(
      `SELECT a.*,
              (SELECT GROUP_CONCAT(g.name, ', ') FROM album_genres ag JOIN genres g ON g.id = ag.genre_id WHERE ag.album_id = a.id) as genres
       FROM albums a WHERE a.id = ?`
    )
    .get(albumId) as any;
  if (!album) return null;

  const tracks = db
    .prepare('SELECT title FROM tracks WHERE album_id = ? ORDER BY disc_number, track_number LIMIT 15')
    .all(albumId) as Array<{ title: string }>;

  const uiLang = (getSetting('ui_language', 'es') || 'es').toLowerCase().slice(0, 2);
  const LANG_NAMES: Record<string, string> = {
    en: 'English',
    es: 'Spanish',
    pt: 'Portuguese',
    fr: 'French',
    de: 'German',
    it: 'Italian',
    ja: 'Japanese',
    ko: 'Korean',
    zh: 'Chinese',
    nl: 'Dutch',
    pl: 'Polish',
    ru: 'Russian',
  };
  const targetLang = LANG_NAMES[uiLang] || uiLang;

  const prompt = [
    `Write a concise editorial review (2 paragraphs, max 160 words) strictly in ${targetLang}, in the style of a specialized music magazine, about the following album.`,
    `Do not invent dates or record labels if not provided. Focus on the artistic context, sound, and flow of the record.`,
    `Album: "${album.title}"`,
    `Artist: ${album.album_artist || 'Unknown'}`,
    album.year ? `Year: ${album.year}` : '',
    album.genres ? `Genres: ${album.genres}` : '',
    tracks.length > 0 ? `Notable tracks: ${tracks.map((t) => t.title).join(', ')}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  try {
    const res = await callLlm(prompt);
    let i18nMap: Record<string, string> = {};
    try {
      const parsed = JSON.parse(album.review_i18n_json || '{}');
      if (parsed && typeof parsed === 'object') i18nMap = { ...parsed };
    } catch {
      // ignore
    }
    i18nMap[uiLang] = res.text;
    const jsonStr = JSON.stringify(i18nMap);
    if (uiLang === 'en') {
      db.prepare('UPDATE albums SET review_en = ?, review_i18n_json = ?, review_source = ? WHERE id = ?').run(res.text, jsonStr, res.source, albumId);
    } else if (uiLang === 'es') {
      db.prepare('UPDATE albums SET review_es = ?, review_i18n_json = ?, review_source = ? WHERE id = ?').run(res.text, jsonStr, res.source, albumId);
    } else {
      db.prepare('UPDATE albums SET review_i18n_json = ?, review_source = ? WHERE id = ?').run(jsonStr, res.source, albumId);
    }
    return { review: res.text, source: res.source };
  } catch {
    return null;
  }
}
