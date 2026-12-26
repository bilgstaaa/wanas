export type DashboardTone = "report" | "preview" | "welcome";

type ToneNote = {
  frequency: number;
  delay: number;
  duration: number;
};

const toneNotes: Record<DashboardTone, readonly ToneNote[]> = {
  report: [
    { frequency: 740, delay: 0, duration: 0.14 },
    { frequency: 988, delay: 0.16, duration: 0.22 },
  ],
  preview: [{ frequency: 659, delay: 0, duration: 0.14 }],
  welcome: [
    { frequency: 523, delay: 0, duration: 0.14 },
    { frequency: 659, delay: 0.13, duration: 0.14 },
    { frequency: 784, delay: 0.26, duration: 0.2 },
  ],
};

const toneVolume: Record<DashboardTone, number> = {
  report: 0.055,
  preview: 0.025,
  welcome: 0.035,
};

export function createDashboardAudioContext(): AudioContext {
  if (typeof window === "undefined" || typeof window.AudioContext === "undefined") {
    throw new Error("Web Audio API is not supported.");
  }
  return new window.AudioContext();
}

export async function unlockDashboardAudio(
  context: AudioContext,
): Promise<void> {
  if (context.state !== "running") await context.resume();
  if (context.state !== "running") {
    throw new Error("Dashboard audio context could not be resumed.");
  }
}

export async function playDashboardTone(
  context: AudioContext,
  tone: DashboardTone,
): Promise<void> {
  await unlockDashboardAudio(context);

  const startTime = context.currentTime;
  const oscillatorType = tone === "report" ? "triangle" : "sine";
  for (const note of toneNotes[tone]) {
    const oscillator = context.createOscillator();
    const volume = context.createGain();
    const startedAt = startTime + note.delay;
    const endedAt = startedAt + note.duration;

    oscillator.type = oscillatorType;
    oscillator.frequency.setValueAtTime(note.frequency, startedAt);
    volume.gain.setValueAtTime(0.0001, startedAt);
    volume.gain.exponentialRampToValueAtTime(
      toneVolume[tone],
      startedAt + 0.018,
    );
    volume.gain.exponentialRampToValueAtTime(0.0001, endedAt);
    oscillator.connect(volume);
    volume.connect(context.destination);
    oscillator.onended = () => {
      oscillator.disconnect();
      volume.disconnect();
    };
    oscillator.start(startedAt);
    oscillator.stop(endedAt + 0.01);
  }
}
