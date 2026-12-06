import { GoogleGenAI, Type } from '@google/genai';

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

export interface AiAssistResult {
  reply: string;
  urgencyLevel: 'LIFE_THREATENING' | 'URGENT' | 'MODERATE' | 'INFORMATIONAL';
  recommendedCategory: string;
  shouldPromptSos: boolean;
  firstAidSteps: string[];
  disclaimer: string;
}

export async function runEmergencyAiAssist(params: {
  message: string;
  language: 'en' | 'bn';
  context?: {
    bloodGroup?: string;
    allergies?: string;
    conditions?: string;
    district?: string;
  };
}): Promise<AiAssistResult> {
  const { message, language, context } = params;

  const systemInstruction = `You are the LifeLine Bangladesh (LifeLine BD) Multilingual Emergency & First-Aid Guidance Assistant.
CRITICAL SAFETY RULES:
1. NEVER claim to provide a medical diagnosis, prescribe prescription-only medication, or replace a licensed physician.
2. If the user describes potentially life-threatening symptoms (chest pain, difficulty breathing, severe bleeding, unconsciousness, stroke signs, major road trauma, drowning, severe burns, anaphylaxis), set urgencyLevel to "LIFE_THREATENING", set shouldPromptSos to true, and immediately prioritize calling 999 or triggering the LifeLine BD 1-Tap SOS while offering safe interim first-aid steps.
3. Never claim an ambulance or responder has been automatically dispatched by you — SOS creation always requires explicit user confirmation.
4. Respond naturally in ${language === 'bn' ? 'Bangla (বাংলা)' : 'English'}, keeping steps calm, clear, numbered, and practical for Bangladesh context (e.g., referencing 999 and nearby verified hospitals).
5. Always include a concise non-diagnostic safety disclaimer in the same language.`;

  const contextLines = [
    context?.district ? `User District: ${context.district}` : '',
    context?.bloodGroup ? `Known Blood Group: ${context.bloodGroup}` : '',
    context?.allergies ? `Known Allergies: ${context.allergies}` : '',
    context?.conditions ? `Known Conditions: ${context.conditions}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const prompt = `${contextLines ? `Context:\n${contextLines}\n\n` : ''}User Query:\n${message}`;

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: prompt,
    config: {
      systemInstruction,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          reply: {
            type: Type.STRING,
            description: 'Clear, empathetic, calm response in the requested language.',
          },
          urgencyLevel: {
            type: Type.STRING,
            description: 'One of LIFE_THREATENING, URGENT, MODERATE, INFORMATIONAL.',
          },
          recommendedCategory: {
            type: Type.STRING,
            description:
              'Best matching category: MEDICAL, ROAD_ACCIDENT, BLOOD, AMBULANCE, HEART, FIRE, DISASTER, RESCUE, HOSPITAL, OTHER.',
          },
          shouldPromptSos: {
            type: Type.BOOLEAN,
            description: 'True if user should be shown a confirmation button to trigger SOS.',
          },
          firstAidSteps: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: 'Up to 4 concise, safe interim steps while waiting for help.',
          },
          disclaimer: {
            type: Type.STRING,
            description: 'Brief non-diagnostic medical guidance disclaimer in the user language.',
          },
        },
        required: [
          'reply',
          'urgencyLevel',
          'recommendedCategory',
          'shouldPromptSos',
          'firstAidSteps',
          'disclaimer',
        ],
      },
    },
  });

  const raw = (response.text ?? '{}').trim();
  const parsed = JSON.parse(raw) as Partial<AiAssistResult>;
  const validLevels = ['LIFE_THREATENING', 'URGENT', 'MODERATE', 'INFORMATIONAL'] as const;
  const urgencyLevel = validLevels.includes(parsed.urgencyLevel as (typeof validLevels)[number])
    ? (parsed.urgencyLevel as AiAssistResult['urgencyLevel'])
    : 'URGENT';

  return {
    reply: parsed.reply || 'Please contact emergency services (999) or a licensed doctor immediately.',
    urgencyLevel,
    recommendedCategory: parsed.recommendedCategory || 'MEDICAL',
    shouldPromptSos: Boolean(parsed.shouldPromptSos),
    firstAidSteps: Array.isArray(parsed.firstAidSteps) ? parsed.firstAidSteps.slice(0, 5) : [],
    disclaimer:
      parsed.disclaimer ||
      (language === 'bn'
        ? 'এটি কেবল প্রাথমিক সহায়তা নির্দেশনা, কোনো চিকিৎসকের রোগ নির্ণয় নয়।'
        : 'This is first-aid guidance only and not a medical diagnosis.'),
  };
}
