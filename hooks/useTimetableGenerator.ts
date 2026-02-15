
import { useState, useCallback, useEffect } from 'react';
import { Constraints, Subject, TimetableData, SavedTimetable, LectureType } from '../types';
import { generateAITimetable } from '../services/geminiService';
import { generateMockSchedule } from '../utils/timetableGenerator';

const STORAGE_KEY = 'saved_timetables';

export const useTimetableGenerator = (initialData?: SavedTimetable | null) => {
  const [isGenerating, setIsGenerating] = useState(false);
  const [status, setStatus] = useState<string>('');
  const [progress, setProgress] = useState<number>(0);
  const [error, setError] = useState<string | null>(null);
  const [timetable, setTimetable] = useState<TimetableData | null>(null);

  const [constraints, setConstraints] = useState<Constraints>({
    collegeName: 'Chronos Tech Institute',
    department: 'Computer Science',
    workingDays: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'],
    dayTimings: {
      'Monday': { start: '08:00', end: '14:45' },
      'Tuesday': { start: '08:00', end: '14:45' },
      'Wednesday': { start: '08:00', end: '14:45' },
      'Thursday': { start: '08:00', end: '14:45' },
      'Friday': { start: '08:00', end: '14:45' }
    },
    breaks: [
      { id: '1', label: 'Short Break', duration: 15, afterLecture: 2 },
      { id: '2', label: 'Lunch Break', duration: 30, afterLecture: 4 }
    ],
    customRules: `WEDNESDAY LOGIC:
First Slot: Batch P -> CN Practical (Lab 3D), Batch Q -> CJ Practical (Lab 08)
After Short Break: Batch P -> OR Practical (Lab 10)

THURSDAY LOGIC:
First Slot: Batch P -> CJ Practical (Lab 08), Batch Q -> CN Practical (Lab 3D)
Remaining: Theory (Room 619)

FRIDAY LOGIC:
Morning: Theory
-After Break Time: Batch Q -> MP Practical (Lab 10) = 10:15 to 12:15
After Lunch: Batch P -> MP Practical (Lab 12), Batch Q -> OR Practical (Lab 13)

BREAKS:
Short Break: 10:00-10:15
Lunch Break: 12:15-12:45`
  });

  const [subjects, setSubjects] = useState<Subject[]>([]);

  useEffect(() => {
    if (initialData) {
      setTimetable(initialData.data);
      setConstraints(initialData.constraints);
      setSubjects(initialData.subjects);
    }
  }, [initialData]);

  const parseAIError = (err: any): string => {
    const msg = err?.message || "";
    const lowerMsg = msg.toLowerCase();

    if (lowerMsg.includes('api key') || lowerMsg.includes('401') || lowerMsg.includes('403')) {
      return "Authentication Failed: Please check if your Gemini API key is active and correctly configured.";
    }
    
    if (lowerMsg.includes('quota') || lowerMsg.includes('429') || lowerMsg.includes('rate limit')) {
      return "Service Busy: AI quota exceeded. Please wait a minute before trying again.";
    }

    if (lowerMsg.includes('safety') || lowerMsg.includes('blocked')) {
      return "Security Block: The request was flagged by AI safety filters. Avoid using sensitive terms in subject names.";
    }

    if (lowerMsg.includes('json') || lowerMsg.includes('syntax')) {
      return "Processing Error: The AI generated an unreadable schedule. Retrying usually fixes this.";
    }

    if (lowerMsg.includes('network') || lowerMsg.includes('fetch')) {
      return "Connection Lost: Check your internet connection and try again.";
    }

    return msg || "Generation Error: An unknown error occurred in the neural engine.";
  };

  const generate = async (useAI: boolean = true) => {
    // PRE-FLIGHT VALIDATION
    if (subjects.length === 0) {
      setError("Setup Incomplete: You must add at least 1 subject to the curriculum before generating.");
      return;
    }

    setIsGenerating(true);
    setError(null);
    setProgress(5);
    setStatus('Initializing AI Neural Engine...');

    try {
      if (useAI) {
        setStatus('Consulting AI Model...');
        setProgress(20);
        
        const result = await generateAITimetable(constraints, subjects);
        
        setProgress(100);
        setStatus('Optimization Complete');
        setTimetable(result);
      } else {
        setStatus('Building Draft Schedule...');
        setProgress(50);
        
        const result = generateMockSchedule(
          constraints.workingDays, 
          subjects, 
          '08:00', 
          '14:45', 
          constraints.breaks, 
          constraints.dayTimings
        );
        
        setProgress(100);
        setTimetable({ days: result });
      }
    } catch (err: any) {
      console.error("Timetable generation failed:", err);
      setError(parseAIError(err));
      // Reset progress so user can try again
      setProgress(0);
    } finally {
      setIsGenerating(false);
      setStatus('');
    }
  };

  const saveTimetable = useCallback(() => {
    if (!timetable) return;

    try {
      const saved: SavedTimetable = {
        id: crypto.randomUUID(),
        data: timetable,
        constraints,
        subjects,
        timestamp: Date.now()
      };

      const existingJson = localStorage.getItem(STORAGE_KEY);
      const existing: SavedTimetable[] = existingJson ? JSON.parse(existingJson) : [];
      
      localStorage.setItem(STORAGE_KEY, JSON.stringify([saved, ...existing]));
      return saved;
    } catch (e) {
      setError("Local Storage Error: Could not save timetable. Is your browser storage full?");
      return null;
    }
  }, [timetable, constraints, subjects]);

  const loadTimetable = useCallback((saved: SavedTimetable) => {
    setTimetable(saved.data);
    setConstraints(saved.constraints);
    setSubjects(saved.subjects);
  }, []);

  return {
    isGenerating,
    status,
    progress,
    error,
    timetable,
    constraints,
    setConstraints,
    subjects,
    setSubjects,
    generate,
    saveTimetable,
    loadTimetable,
    setTimetable,
    setError
  };
};
