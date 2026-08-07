import { GoogleGenAI } from '@google/genai';
import fs from 'fs';
import path from 'path';

let apiKey = process.env.GEMINI_API_KEY;
if (!apiKey) {
  const envPath = path.join(process.cwd(), '.env.local');
  if (fs.existsSync(envPath)) {
    const envContent = fs.readFileSync(envPath, 'utf-8');
    const match = envContent.match(/GEMINI_API_KEY\s*=\s*(?:["']?)([^"'\r\n]+)/);
    if (match) apiKey = match[1].trim();
  }
}

const ai = new GoogleGenAI({ apiKey });

async function check() {
  const models = [
    'gemini-2.5-flash-lite',
    'gemini-2.0-flash-lite',
    'gemini-3.5-flash',
    'gemini-3.1-flash-lite',
    'gemini-flash-lite-latest',
    'gemini-3-flash-preview'
  ];
  for (const m of models) {
    try {
      const res = await ai.models.generateContent({ model: m, contents: 'Say hi' });
      console.log(`Model ${m}: SUCCESS -> "${res.text?.trim()}"`);
    } catch(e: any) {
      console.log(`Model ${m}: FAILED ->`, e.message?.slice(0, 150) || e.status);
    }
  }
}
check();
