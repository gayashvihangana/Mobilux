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

// ── What it probably is, and what we suggest ─────────────────────────
// Shown once the customer has picked the problem and the phone, before they
// send the request. Worded as a likely cause, never a promise: the shop
// confirms it after looking at the phone, and tells them the price first.

export type Advice = {
  /** "Probably…": the likely cause, in plain words. */
  likely: string;
  /** The repair the shop would suggest. */
  fix: string;
  /** Said plainly when acting fast or stopping something matters. */
  urgent?: string;
};

const ADVICE: Record<string, Advice> = {
  "screen/cracked": {
    likely: "The top glass is broken, but the display under it still works.",
    fix: "Screen glass replacement. If the touch acts up too, a full screen.",
  },
  "screen/line": {
    likely: "The display panel is damaged, often after a drop or pressure. Sometimes it's only the screen connector.",
    fix: "Screen replacement. We check the connector first, in case that's all it is.",
  },
  "screen/green-white": {
    likely: "The OLED display has failed. Common on iPhones and Samsungs after a knock, or with age.",
    fix: "OLED screen replacement.",
  },
  "screen/no-picture": {
    likely: "The screen or its connection has failed, while the phone itself still works.",
    fix: "Screen replacement, or a display-circuit repair on the board if the screen is fine.",
  },
  "screen/touch": {
    likely: "The touch layer of the screen is damaged. Less often, a touch chip on the board.",
    fix: "Screen replacement in most cases. Board repair if the touch chip is the problem.",
  },
  "screen/flicker": {
    likely: "A loose or damaged display connector, or a screen that's starting to fail.",
    fix: "Connector check and clean first, then screen replacement if needed.",
  },
  "screen/spots": {
    likely: "The display is cracked inside and the 'ink' is spreading.",
    fix: "Screen replacement, before the spots grow.",
    urgent: "These spots usually spread, so it's better not to wait.",
  },
  "screen/dim": {
    likely: "The screen or its backlight is failing, or a low-quality screen was fitted before.",
    fix: "Screen replacement, or backlight repair on the board.",
  },
  "power/dead": {
    likely: "Usually a dead battery, a charging problem, or a fault on the board.",
    fix: "Battery and charging test first, then chip-level board repair if needed.",
  },
  "power/dead-charging": {
    likely: "A power surge or a bad charger damaged the charging chip on the board.",
    fix: "Charging chip (power IC) repair on the board.",
  },
  "power/dead-drop": {
    likely: "A connector came loose, or a joint on the board cracked from the fall.",
    fix: "Inspection, then board repair.",
  },
  "power/dead-wet": {
    likely: "Water shorted the board and is corroding it.",
    fix: "Ultrasonic cleaning and board repair.",
    urgent: "Don't charge it or try to turn it on. Bring it in as soon as you can.",
  },
  "power/drains": {
    likely: "The battery is worn out, or something is using power in the background.",
    fix: "Battery health check, then battery replacement.",
  },
  "power/shuts-off": {
    likely: "The battery is worn out and can't keep the phone running.",
    fix: "Battery replacement.",
  },
  "power/swollen": {
    likely: "The battery is swelling. This is not safe to keep using.",
    fix: "Battery replacement, as soon as possible.",
    urgent: "Stop charging it, and don't press on the screen or back.",
  },
  "power/hot": {
    likely: "A failing battery, a short on the board, or an app working too hard.",
    fix: "Heat check, then battery or board repair.",
  },
  "restart/logo-loop": {
    likely: "Damaged software, or a hardware fault (often the battery, memory or a chip) that keeps restarting it.",
    fix: "Software repair first, keeping your data where we can. Board repair if it's hardware.",
  },
  "restart/restarts": {
    likely: "Usually a weak battery or a loose part. Sometimes the software.",
    fix: "Battery and hardware check, then the right fix.",
  },
  "restart/slow": {
    likely: "Full storage, old software, or the phone's memory wearing out.",
    fix: "Clean-up and software reinstall, keeping your data where we can.",
  },
  "restart/locked": {
    likely: "The phone is locked by its password or pattern.",
    fix: "Unlocking by resetting the phone. Bring proof it's yours. Data may be lost.",
  },
  "restart/update": {
    likely: "An update stopped halfway and the software is damaged.",
    fix: "Software repair and reinstall.",
  },
  "restart/virus": {
    likely: "A harmful app is showing ads or using your data.",
    fix: "Clean-up and removing the bad apps.",
  },
  "restart/backup": {
    likely: "You need your photos, contacts or chats saved or moved.",
    fix: "Data backup, and moving it to your new phone if you like.",
  },
  "water/works-strange": {
    likely: "Water is inside and starting to corrode the board.",
    fix: "Ultrasonic cleaning and drying, before it gets worse.",
    urgent: "Corrosion keeps spreading. The sooner it's cleaned, the better.",
  },
  "water/no-power": {
    likely: "Water shorted the board.",
    fix: "Ultrasonic cleaning and board repair.",
    urgent: "Don't charge it or try to turn it on. Bring it in as soon as you can.",
  },
  "water/screen": {
    likely: "Water got in behind the screen.",
    fix: "Cleaning and drying. Screen replacement if the display is damaged.",
  },
  "water/sound": {
    likely: "Water in the speaker or microphone.",
    fix: "Cleaning, or speaker or microphone replacement.",
  },
  "water/charging": {
    likely: "Corrosion in the charging port.",
    fix: "Port cleaning, or charging port replacement.",
  },
  "water/camera": {
    likely: "Moisture inside the camera.",
    fix: "Cleaning and drying, or camera replacement.",
  },
  "charging/not-charging": {
    likely: "A faulty charging port, cable or charging chip.",
    fix: "Port check and cleaning, then charging port replacement or charging chip repair.",
  },
  "charging/angle": {
    likely: "The charging port is worn or loose.",
    fix: "Charging port replacement.",
  },
  "charging/slow": {
    likely: "Dirt in the port, a weak cable, or a worn battery.",
    fix: "Port cleaning and a battery check.",
  },
  "charging/moisture": {
    likely: "Liquid or dirt in the charging port.",
    fix: "Port cleaning and drying.",
  },
  "charging/wireless": {
    likely: "The wireless charging coil or its connection is damaged.",
    fix: "Wireless charging coil repair.",
  },
  "charging/on-off": {
    likely: "A loose or dirty charging port.",
    fix: "Port cleaning, or charging port replacement.",
  },
  "sound/earpiece": {
    likely: "The earpiece is blocked with dirt, or has failed.",
    fix: "Earpiece cleaning or replacement.",
  },
  "sound/speaker": {
    likely: "The loudspeaker has failed or is blocked.",
    fix: "Loudspeaker replacement.",
  },
  "sound/crackly": {
    likely: "The speaker is damaged or blocked.",
    fix: "Speaker cleaning or replacement.",
  },
  "sound/mic": {
    likely: "The microphone is blocked or damaged.",
    fix: "Microphone cleaning or replacement.",
  },
  "sound/headphone-mode": {
    likely: "Dirt or moisture in the port makes the phone think headphones are plugged in.",
    fix: "Port cleaning, or port replacement.",
  },
  "camera/back": {
    likely: "The camera or its connector has failed.",
    fix: "Back camera replacement.",
  },
  "camera/front": {
    likely: "The selfie camera or its connector has failed.",
    fix: "Front camera replacement.",
  },
  "camera/blurry": {
    likely: "The focus part of the camera is damaged, or the lens is dirty or cracked.",
    fix: "Lens cleaning, or camera replacement.",
  },
  "camera/shaking": {
    likely: "The camera's stabiliser is damaged, often by a drop or a motorbike mount.",
    fix: "Camera replacement.",
  },
  "camera/glass": {
    likely: "The glass cover over the camera is broken.",
    fix: "Camera glass replacement. Usually quick.",
  },
  "camera/flash": {
    likely: "The flash light or its circuit has failed.",
    fix: "Flash repair, or a small board repair.",
  },
  "buttons/power-button": {
    likely: "The button or its thin cable inside is worn.",
    fix: "Power button cable replacement.",
  },
  "buttons/volume": {
    likely: "The buttons or their thin cable inside are worn.",
    fix: "Volume button cable replacement.",
  },
  "buttons/back-glass": {
    likely: "The back glass is broken.",
    fix: "Back glass replacement.",
  },
  "buttons/bent": {
    likely: "The frame or body is bent or broken.",
    fix: "Body or frame replacement.",
  },
  "buttons/face-id": {
    likely: "The Face ID or fingerprint sensor, or its cable, is damaged. Often after a drop or water.",
    fix: "Sensor check, and repair where it can be done.",
  },
  "buttons/vibrate": {
    likely: "The vibration motor has failed.",
    fix: "Vibration motor replacement.",
  },
  "network/no-service": {
    likely: "A fault in the antenna or the network chip, or a wrong network setting.",
    fix: "Settings check, then antenna or board repair.",
  },
  "network/sim": {
    likely: "The SIM reader is damaged, or there is a fault on the board.",
    fix: "SIM reader repair.",
  },
  "network/calls": {
    likely: "A fault in the antenna or the network chip.",
    fix: "Network check, then board repair.",
  },
  "network/data": {
    likely: "Network settings, or a fault in the network chip.",
    fix: "Settings reset, then board repair if needed.",
  },
  "network/wifi": {
    likely: "The Wi-Fi chip or antenna. A greyed-out Wi-Fi switch is usually the chip.",
    fix: "Wi-Fi chip-level repair.",
  },
  "network/bluetooth": {
    likely: "The Bluetooth chip or antenna.",
    fix: "Chip-level repair on the board.",
  },
  "other/not-sure": {
    likely: "We need to see the phone to know.",
    fix: "A full check at the shop.",
  },
  "other/many": {
    likely: "A few different things need fixing.",
    fix: "A full check, then one price for everything.",
  },
};

const UNKNOWN: Advice = {
  likely: "We need to look at it to be sure.",
  fix: "A check at the shop, then we tell you the fix and the price.",
};

/** What the phone probably has, and the repair we would suggest. */
export function adviceFor(groupId: string | null, choiceId: string | null): Advice {
  return ADVICE[`${groupId}/${choiceId}`] ?? UNKNOWN;
}
