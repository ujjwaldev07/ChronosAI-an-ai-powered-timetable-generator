
import { GoogleGenAI, Type } from "@google/genai";
import { Constraints, Subject, TimetableData } from "../types";

export const generateAITimetable = async (constraints: Constraints, subjects: Subject[]): Promise<TimetableData> => {
  if (!process.env.API_KEY) {
    throw new Error("API Key is missing. Please ensure your environment is configured correctly.");
  }

  const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });

  // Build a string that describes the specific operating hours for each day
  const dailyTimings = constraints.workingDays.map(day => {
    const timing = constraints.dayTimings[day] || { start: '08:00', end: '15:00' };
    return `- ${day}: ${timing.start} to ${timing.end}`;
  }).join('\n');

  // Condensed inventory list for token efficiency
  const daySpecificAllocation = constraints.workingDays.map(day => {
    const daySubjects = subjects.filter(s => s.day === day);
    if (daySubjects.length === 0) return `Day: ${day} [Wait for general assignment]`;
    
    const subjectList = daySubjects.map(s => 
       `- ${s.name} (${s.type}, Room: ${s.assignedRoom}, Batches: ${s.batches.length ? s.batches.join(',') : 'Full Class'})`
    ).join('\n');

    return `Day: ${day} Inventory:\n${subjectList}`;
  }).join('\n');

  const prompt = `
    TASK: Generate a valid Weekly Timetable JSON object.
    COLLEGE: ${constraints.collegeName}
    DEPARTMENT: ${constraints.department}
    
    OPERATING HOURS:
    ${dailyTimings}
    
    SPECIFIC CONSTRAINTS & LOGIC (PRIORITY):
    ${constraints.customRules || "Follow standard scheduling rules."}

    SUBJECT INVENTORY BY DAY:
    ${daySpecificAllocation}

    STRICT REQUIREMENTS:
    1. You MUST generate entries for all working days: ${constraints.workingDays.join(', ')}.
    2. Respect the custom logic for Wed/Thu/Fri provided in the constraints.
    3. Practical sessions should be 2 hours (120 mins). Theory sessions are 1 hour (60 mins).
    4. Ensure no overlap for the same room or same teacher.
    5. Output must be a SINGLE valid JSON object.
  `;

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-3-flash-preview',
      contents: prompt,
      config: {
        temperature: 0.1, // Low temperature for high precision and consistent JSON
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            days: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  day: { type: Type.STRING },
                  entries: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        id: { type: Type.STRING },
                        timeStart: { type: Type.STRING },
                        timeEnd: { type: Type.STRING },
                        subjectName: { type: Type.STRING },
                        teacher: { type: Type.STRING },
                        room: { type: Type.STRING },
                        type: { type: Type.STRING },
                        batches: { type: Type.ARRAY, items: { type: Type.STRING } },
                        isBreak: { type: Type.BOOLEAN },
                        breakLabel: { type: Type.STRING }
                      },
                      required: ["timeStart", "timeEnd", "subjectName", "room", "isBreak"]
                    }
                  }
                },
                required: ["day", "entries"]
              }
            }
          },
          required: ["days"]
        }
      }
    });

    const text = response.text;
    if (!text) {
      throw new Error("The AI returned an empty response. Please try again.");
    }

    const data = JSON.parse(text);
    
    // Basic structural validation
    if (!data.days || !Array.isArray(data.days)) {
      throw new Error("The AI generated an invalid data structure (missing days array).");
    }

    return data as TimetableData;
  } catch (e: any) {
    console.error("Gemini Service Error:", e);
    if (e instanceof SyntaxError) {
      throw new Error("AI response formatting error: The generated schedule contained invalid characters.");
    }
    throw e;
  }
};
