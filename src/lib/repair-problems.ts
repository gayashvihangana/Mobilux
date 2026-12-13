// What a customer picks on the home page's "What happened to your phone?"
// steps: first one of a few broad groups, then the closer match inside it.
// Plain data, so the shop sees the same words the customer tapped: the group
// and the choice are saved as the repair's issue title and description.
//
// `icon` names a lucide icon; the flow maps the name to the component so this
// file stays free of React.

export type ProblemIcon =
  | "screen"
  | "crack"
  | "line"
  | "palette"
  | "eye-off"
  | "touch"
  | "flicker"
  | "spot"
  | "sun-dim"
  | "power"
  | "battery-low"
  | "battery-warning"
  | "battery-charging"
  | "drop-phone"
  | "thermometer"
  | "power-off"
  | "restart"
  | "logo-loop"
  | "lock"
  | "slow"
  | "update"
  | "bug"
  | "backup"
  | "water"
  | "rain"
  | "plug"
  | "plug-angle"
  | "slow-charge"
  | "wireless"
  | "sound"
  | "ear"
  | "speaker-off"
  | "mic"
  | "headphones"
  | "camera"
  | "camera-off"
  | "selfie"
  | "blur"
  | "shake"
  | "flash"
  | "buttons"
  | "volume-buttons"
  | "back-glass"
  | "bent"
  | "face-id"
  | "vibrate"
  | "signal"
  | "sim"
  | "wifi"
  | "bluetooth"
  | "phone-call"
  | "data"
  | "other"
  | "question"
  | "layers"
  | "pencil";

export type ProblemChoice = {
  id: string;
  label: string;
  /** A few words under the label, to help someone tell two choices apart. */
  hint?: string;
  icon: ProblemIcon;
  /** Asks the customer to say it in their own words before moving on. */
  describe?: boolean;
};

export type ProblemGroup = {
  id: string;
  label: string;
  hint: string;
  icon: ProblemIcon;
  /** The second question, e.g. "What's wrong with the screen?" */
  question: string;
  /** Shown above the choices when it matters right now, e.g. for water. */
  tip?: string;
  choices: ProblemChoice[];
};

const SOMETHING_ELSE: ProblemChoice = {
  id: "other",
  label: "Something else",
  hint: "Tell us in your own words",
  icon: "pencil",
  describe: true,
};

export const PROBLEM_GROUPS: ProblemGroup[] = [
  {
    id: "screen",
    label: "Screen",
    hint: "Cracked, lines, black, touch",
    icon: "screen",
    question: "What's wrong with the screen?",
    choices: [
      { id: "cracked", label: "Cracked glass", hint: "The picture still shows", icon: "crack" },
      { id: "line", label: "Line on the screen", hint: "Green, pink, white or black line", icon: "line" },
      { id: "green-white", label: "Green or white screen", hint: "Often on iPhones", icon: "palette" },
      { id: "no-picture", label: "No picture, but it rings", hint: "Screen is black, phone is on", icon: "eye-off" },
      { id: "touch", label: "Touch not working", hint: "Or it touches by itself", icon: "touch" },
      { id: "flicker", label: "Flickering or blinking", icon: "flicker" },
      { id: "spots", label: "Black spots or ink marks", hint: "Colours bleeding", icon: "spot" },
      { id: "dim", label: "Very dim or yellowish", icon: "sun-dim" },
      SOMETHING_ELSE,
    ],
  },
  {
    id: "power",
    label: "No power & battery",
    hint: "Won't turn on, drains fast",
    icon: "power",
    question: "What happens when you try to turn it on?",
    choices: [
      { id: "dead", label: "Won't turn on at all", hint: "Nothing on the screen", icon: "power-off" },
      { id: "dead-charging", label: "Died while charging", hint: "Or dead after charging overnight", icon: "battery-charging" },
      { id: "dead-drop", label: "Dead after a drop", hint: "It fell and stopped working", icon: "drop-phone" },
      { id: "dead-wet", label: "Dead after it got wet", icon: "water" },
      { id: "drains", label: "Battery drains fast", icon: "battery-low" },
      { id: "shuts-off", label: "Switches off by itself", hint: "Even at 20% or 30%", icon: "power" },
      { id: "swollen", label: "Battery swollen", hint: "Screen or back lifting up", icon: "battery-warning" },
      { id: "hot", label: "Gets very hot", icon: "thermometer" },
      SOMETHING_ELSE,
    ],
  },
  {
    id: "restart",
    label: "Restarting & software",
    hint: "Stuck on logo, hanging, locked",
    icon: "restart",
    question: "What is the phone doing?",
    choices: [
      { id: "logo-loop", label: "Stuck on the logo", hint: "Keeps restarting (boot loop)", icon: "logo-loop" },
      { id: "restarts", label: "Restarts now and then", hint: "Works, then turns off and on", icon: "restart" },
      { id: "slow", label: "Slow or hanging", hint: "Apps close by themselves", icon: "slow" },
      { id: "locked", label: "Forgot password or pattern", icon: "lock" },
      { id: "update", label: "Update failed", hint: "Stuck while updating", icon: "update" },
      { id: "virus", label: "Pop-up ads or virus", icon: "bug" },
      { id: "backup", label: "Save or move my data", hint: "Photos, contacts, WhatsApp", icon: "backup" },
      SOMETHING_ELSE,
    ],
  },
  {
    id: "water",
    label: "Water damage",
    hint: "Fell in water, rain, a spill",
    icon: "water",
    question: "How is the phone now?",
    tip: "Switch it off and don't charge it. The sooner we see it, the better the chance.",
    choices: [
      { id: "works-strange", label: "Still works, acting strange", icon: "question" },
      { id: "no-power", label: "Won't turn on", icon: "power-off" },
      { id: "screen", label: "Screen has lines or spots", icon: "line" },
      { id: "sound", label: "No sound or muffled sound", icon: "speaker-off" },
      { id: "charging", label: "Stopped charging", icon: "plug" },
      { id: "camera", label: "Camera foggy or not working", icon: "camera-off" },
      SOMETHING_ELSE,
    ],
  },
  {
    id: "charging",
    label: "Charging",
    hint: "Not charging, loose cable",
    icon: "plug",
    question: "What happens when you charge it?",
    choices: [
      { id: "not-charging", label: "Not charging at all", icon: "plug" },
      { id: "angle", label: "Charges only at an angle", hint: "Cable feels loose", icon: "plug-angle" },
      { id: "slow", label: "Charges very slowly", icon: "slow-charge" },
      { id: "moisture", label: "Says moisture detected", hint: "Or liquid in the port", icon: "water" },
      { id: "wireless", label: "Wireless charging stopped", icon: "wireless" },
      { id: "on-off", label: "Charging goes on and off", icon: "battery-charging" },
      SOMETHING_ELSE,
    ],
  },
  {
    id: "sound",
    label: "Sound & calls",
    hint: "Speaker, earpiece, mic",
    icon: "sound",
    question: "What's wrong with the sound?",
    choices: [
      { id: "earpiece", label: "Can't hear callers", hint: "Earpiece is quiet or silent", icon: "ear" },
      { id: "speaker", label: "Speaker not working", hint: "No ringtone or music", icon: "speaker-off" },
      { id: "crackly", label: "Sound is low or crackly", icon: "sound" },
      { id: "mic", label: "Callers can't hear me", hint: "Microphone problem", icon: "mic" },
      { id: "headphone-mode", label: "Stuck in headphone mode", icon: "headphones" },
      SOMETHING_ELSE,
    ],
  },
  {
    id: "camera",
    label: "Camera",
    hint: "Black, blurry, shaking",
    icon: "camera",
    question: "What's wrong with the camera?",
    choices: [
      { id: "back", label: "Back camera not working", hint: "Black or won't open", icon: "camera-off" },
      { id: "front", label: "Selfie camera not working", icon: "selfie" },
      { id: "blurry", label: "Blurry, won't focus", icon: "blur" },
      { id: "shaking", label: "Shaking or buzzing", hint: "Picture won't stay still", icon: "shake" },
      { id: "glass", label: "Camera glass cracked", icon: "crack" },
      { id: "flash", label: "Flash or torch not working", icon: "flash" },
      SOMETHING_ELSE,
    ],
  },
  {
    id: "buttons",
    label: "Buttons & body",
    hint: "Buttons, back glass, Face ID",
    icon: "buttons",
    question: "Which part needs fixing?",
    choices: [
      { id: "power-button", label: "Power button", hint: "Stuck or not clicking", icon: "power" },
      { id: "volume", label: "Volume buttons", icon: "volume-buttons" },
      { id: "back-glass", label: "Back glass cracked", icon: "back-glass" },
      { id: "bent", label: "Bent or broken frame", icon: "bent" },
      { id: "face-id", label: "Face ID or fingerprint", hint: "Not unlocking", icon: "face-id" },
      { id: "vibrate", label: "No vibration", icon: "vibrate" },
      SOMETHING_ELSE,
    ],
  },
  {
    id: "network",
    label: "Network & signal",
    hint: "No service, SIM, Wi-Fi",
    icon: "signal",
    question: "What isn't connecting?",
    choices: [
      { id: "no-service", label: "No signal or no service", icon: "signal" },
      { id: "sim", label: "SIM not detected", icon: "sim" },
      { id: "calls", label: "Calls drop or won't connect", icon: "phone-call" },
      { id: "data", label: "Mobile data not working", icon: "data" },
      { id: "wifi", label: "Wi-Fi not working", hint: "Or the switch is greyed out", icon: "wifi" },
      { id: "bluetooth", label: "Bluetooth not working", icon: "bluetooth" },
      SOMETHING_ELSE,
    ],
  },
  {
    id: "other",
    label: "Something else",
    hint: "Not sure, or many problems",
    icon: "other",
    question: "Tell us a little more",
    choices: [
      { id: "not-sure", label: "Not sure what's wrong", hint: "Please check it for me", icon: "question" },
      { id: "many", label: "More than one problem", icon: "layers", describe: true },
      { ...SOMETHING_ELSE, hint: "Say it in your own words" },
    ],
  },
];

export function findProblem(groupId: string | null, choiceId: string | null) {
  const group = PROBLEM_GROUPS.find((g) => g.id === groupId) ?? null;
  const choice = group?.choices.find((c) => c.id === choiceId) ?? null;
  return { group, choice };
}

/**
 * What the shop sees on the repair: the title is the path the customer tapped
 * ("Screen: Line on the screen"), and the description repeats it in full with
 * anything they typed.
 */
export function problemText(
  group: ProblemGroup,
  choice: ProblemChoice,
  { ownWords = "", note = "" }: { ownWords?: string; note?: string } = {},
): { title: string; description: string } {
  const words = ownWords.trim();
  const extra = note.trim();
  const title =
    choice.id === "other" && words
      ? `${group.label}: ${words.length > 60 ? `${words.slice(0, 57).trimEnd()}…` : words}`
      : `${group.label}: ${choice.label}`;
  // The hint helps tell choices apart; on a "say it yourself" choice it is
  // only an instruction, and their words follow anyway.
  const hint = choice.hint && !choice.describe ? ` (${choice.hint})` : "";
  const picked = `${group.label} › ${choice.label}${hint}`;
  const lines = [`Picked on the website: ${picked}.`];
  if (words) lines.push("", `In their words: ${words}`);
  if (extra) lines.push("", `Anything else: ${extra}`);
  return { title, description: lines.join("\n") };
}
