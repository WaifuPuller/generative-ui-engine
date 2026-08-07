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

async function list() {
  try {
    const pager = await ai.models.list();
    console.log('Available Models:');
    for await (const m of pager) {
      if (m.name?.includes('flash') || m.name?.includes('pro')) {
        console.log(`- ${m.name}`);
      }
    }
  } catch (e: any) {
    console.error('List error:', e);
  }
}

list();
