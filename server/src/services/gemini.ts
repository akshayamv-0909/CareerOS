import { GoogleGenAI, Type } from '@google/genai';
import { env, isGeminiConfigured } from '../config/env.js';
import type { AssessmentRecord, CareerRecommendation } from '../../../shared/types.js';

let aiClient: GoogleGenAI | null = null;
if (isGeminiConfigured()) {
  aiClient = new GoogleGenAI({ apiKey: env.geminiApiKey });
}

export function getGeminiClient(): GoogleGenAI | null {
  return aiClient;
}

export async function personalizeCareerExplanations(
  answers: AssessmentRecord['answers'],
  candidates: CareerRecommendation[]
): Promise<{ recommendations: CareerRecommendation[]; usedGemini: boolean }> {
  if (!aiClient) {
    return { recommendations: candidates, usedGemini: false };
  }

  try {
    const prompt = `You are a structured career advisor for undergraduate engineering students in India.
Given the student's assessment profile and dataset-matched career candidates below, write a clear, encouraging, honest 2-sentence personalised explanation for EACH career_id explaining why it fits (or serves as an alternative path) based strictly on their subjects, interests, strengths, and matched/missing skills. Do NOT invent new required skills or guarantee job outcomes.

Student profile:
- Academic background: ${answers.academic_background} (${answers.year_of_study})
- Career clarity: ${answers.career_clarity}
- Favourite subjects: ${answers.favourite_subjects.join(', ') || 'Not specified'}
- Interests: ${answers.interests.join(', ') || 'Not specified'}
- Strengths: ${answers.strengths.join(', ') || 'Not specified'}
- Current skills: ${[...answers.technical_skills, ...answers.non_technical_skills].join(', ') || 'None listed yet'}
- Work preference: ${answers.work_preference || 'Not specified'}
- Aspirations: ${answers.aspirations || 'Exploring options'}

Career candidates (dataset-grounded):
${candidates
  .map(
    (c) =>
      `- ${c.career_id} (${c.role_name}): compatibility=${c.compatibility_pct}%, matching=[${c.matching_skills.join(', ')}], missing=[${c.missing_skills.join(', ')}]`
  )
  .join('\n')}`;

    const response = await aiClient.models.generateContent({
      model: env.geminiModel,
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            explanations: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  career_id: { type: Type.STRING },
                  explanation: { type: Type.STRING },
                },
                required: ['career_id', 'explanation'],
              },
            },
          },
          required: ['explanations'],
        },
      },
    });

    const parsed = JSON.parse(response.text || '{}') as {
      explanations?: { career_id: string; explanation: string }[];
    };
    const map = new Map((parsed.explanations || []).map((e) => [e.career_id, e.explanation]));

    return {
      usedGemini: true,
      recommendations: candidates.map((c) => {
        const custom = map.get(c.career_id);
        return custom
          ? { ...c, explanation: custom, generated_by: 'gemini' }
          : c;
      }),
    };
  } catch (err) {
    console.warn('Gemini career explanation fallback:', err instanceof Error ? err.message : err);
    return { recommendations: candidates, usedGemini: false };
  }
}
