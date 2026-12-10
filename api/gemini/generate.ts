import { GoogleGenAI } from '@google/genai';

/**
 * Vercel Serverless Function for POST /api/gemini/generate
 * Requires GEMINI_API_KEY to be configured in Vercel Project Settings -> Environment Variables.
 */
export default async function handler(req: any, res: any) {
  if (req.method === 'OPTIONS') {
    res.setHeader('Allow', 'POST, OPTIONS');
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed. Use POST.' });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    const { prompt, systemInstruction } = body;
    const keyToUse = process.env.GEMINI_API_KEY;

    if (!keyToUse) {
      return res.status(500).json({
        error: 'Chưa cấu hình biến môi trường GEMINI_API_KEY trên máy chủ Vercel.',
      });
    }

    if (!prompt || typeof prompt !== 'string') {
      return res.status(400).json({ error: 'Nội dung prompt không được để trống.' });
    }

    const ai = new GoogleGenAI({ apiKey: keyToUse });

    const candidateModels = [
      'gemini-4-hydrogen',
      'gemini-3.1-flash-lite',
      'gemini-2.5-flash',
      'gemini-flash-latest',
    ];

    let lastError: any = null;
    for (const model of candidateModels) {
      try {
        const response = await ai.models.generateContent({
          model,
          contents: prompt,
          config: systemInstruction
            ? { systemInstruction, temperature: 0.2 }
            : { temperature: 0.2 },
        });

        const text = response.text || '';
        if (text) {
          return res.status(200).json({ text, model });
        }
      } catch (err: any) {
        lastError = err;
        const errStr = String(err?.message || err || '');
        const isAuthError =
          err?.status === 401 ||
          err?.status === 403 ||
          errStr.includes('API_KEY_INVALID') ||
          errStr.includes('PERMISSION_DENIED');

        if (isAuthError) {
          break;
        }
      }
    }

    throw lastError || new Error('Không nhận được phản hồi từ Gemini AI.');
  } catch (error: any) {
    console.error('Gemini API Error in /api/gemini/generate:', error);
    return res.status(500).json({
      error: error?.message || 'Có lỗi xảy ra khi gọi Gemini API.',
    });
  }
}
