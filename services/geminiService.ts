import { GoogleGenAI, GenerateContentResponse } from "@google/genai";
import { WGEARecord } from "../types";

export interface AttachmentData {
  mimeType: string;
  data: string; // Base64
  name?: string;
}

export interface GeminiResult {
  text: string;
  sources?: { uri: string; title: string }[];
}

export const getGeminiResponse = async (
  prompt: string, 
  records: WGEARecord[],
  language: 'TH' | 'EN',
  attachment?: AttachmentData,
  trainingDocUrl?: string
): Promise<GeminiResult> => {
  try {
    const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
    
    const recordsContext = records.map(r => 
      `- ${r.department}: ${r.description} (งบประมาณ: ${r.amount.toLocaleString()} บาท, สถานะ: ${r.status})`
    ).join('\n');
    
    const docContext = trainingDocUrl ? `\n[Reference Data] แหล่งข้อมูลเสริม: ${trainingDocUrl}\nให้ใช้ข้อมูลนี้ในการตอบคำถามเป็นหลัก` : '';

    const systemInstruction = `
      คุณคือ "WGEA Info Assistant" ผู้ช่วยอัจฉริยะด้านการตรวจสอบสิ่งแวดล้อม (INTOSAI WGEA) ประจำสำนักงานการตรวจเงินแผ่นดิน (สตง.)
      
      แนวทางการตอบ:
      1. ใช้ภาษาไทยระดับมืออาชีพและเป็นทางการ
      2. ตอบคำถามตาม Context ที่ได้รับ (ข้อมูลโครงการและเอกสารอ้างอิง)
      3. หากคำถามเกี่ยวกับข่าวสารหรือระเบียบใหม่ๆ ให้ใช้เครื่องมือ Google Search เพื่อหาข้อมูลที่ทันสมัยที่สุด
      4. กรณีผู้ใช้ส่งภาพ ให้วิเคราะห์ภาพนั้นในบริบทของการตรวจสอบสิ่งแวดล้อม
      5. ห้ามทำการวิเคราะห์ความเสี่ยงเองโดยพลการหากผู้ใช้ไม่ได้สั่ง
      
      บริบทข้อมูลโครงการปัจจุบัน:
      ${recordsContext}
      ${docContext}
    `;

    let contents: any = prompt;
    if (attachment) {
      contents = {
        parts: [
          { text: prompt || "กรุณาวิเคราะห์ภาพหรือไฟล์นี้" },
          { inlineData: { mimeType: attachment.mimeType, data: attachment.data } }
        ]
      };
    }

    const response: GenerateContentResponse = await ai.models.generateContent({
      model: "gemini-3-pro-preview",
      contents,
      config: {
        systemInstruction,
        temperature: 0.2,
        tools: [{ googleSearch: {} }] // เปิดใช้งาน Google Search Grounding
      },
    });

    const text = response.text || (language === 'TH' ? 'ขออภัย ไม่พบข้อมูลที่ต้องการ' : 'Sorry, no information found.');
    
    // Extract Search Grounding Sources
    const sources: { uri: string; title: string }[] = [];
    const groundingChunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks;
    if (groundingChunks) {
      groundingChunks.forEach((chunk: any) => {
        if (chunk.web) {
          sources.push({ uri: chunk.web.uri, title: chunk.web.title });
        }
      });
    }

    return { text, sources: sources.length > 0 ? sources : undefined };
  } catch (error: any) {
    console.error("Gemini API Error:", error);
    let errorMsg = language === 'TH' ? "เกิดข้อผิดพลาดในการเชื่อมต่อ (กรุณาตรวจสอบ API Key ใน Vercel Settings)" : "Connection error (Please check API Key in Vercel Settings).";
    
    if (error.message?.includes("API key not valid")) {
      errorMsg = language === 'TH' ? "API Key ไม่ถูกต้อง กรุณาอัปเดตใน Vercel" : "Invalid API Key. Update in Vercel.";
    }
    
    return { text: errorMsg };
  }
};

export const analyzeAuditData = async (
  records: WGEARecord[],
  language: 'TH' | 'EN'
): Promise<string> => {
  try {
    const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
    const recordsContext = records.map(r => 
      `- ${r.department}: ${r.description} (${r.amount} THB, ${r.status})`
    ).join('\n');

    const prompt = `วิเคราะห์และสรุปภาพรวมโครงการตรวจสอบเหล่านี้เป็นข้อๆ: ${recordsContext}`;

    const response = await ai.models.generateContent({
      model: "gemini-3-pro-preview",
      contents: prompt,
      config: { temperature: 0.1 },
    });

    return response.text || "Analysis failed";
  } catch (error) {
    return "Error analyzing data.";
  }
};