import type { Build, Generation } from "../schema/types";

/** Chiave stabile di una combo esatta (usata per aggregare e deduplicare). */
export function comboKey(b: Build): string {
  if (b.kind === "cx") {
    return ["cx", b.lockChip, b.mainBlade, b.assistBlade ?? "-", b.ratchet, b.bit].join("|");
  }
  return ["std", b.blade, b.ratchet, b.bit].join("|");
}

/** Nome leggibile, es. "Wizard Rod 1-60 Hexa" o "Pegasus Blast Wheel 9-60 Low Rush". */
export function comboLabel(b: Build): string {
  if (b.kind === "cx") {
    const blade = [b.lockChip, b.mainBlade, b.assistBlade].filter(Boolean).join(" ");
    return `${blade} ${b.ratchet} ${b.bit}`;
  }
  return `${b.blade} ${b.ratchet} ${b.bit}`;
}

export function generationOf(b: Build): Generation {
  return b.generation;
}

/** Parti di una build, per la vista "Singole parti". */
export function partsOf(b: Build): { partType: "blade" | "ratchet" | "bit" | "lockChip" | "mainBlade" | "assistBlade"; name: string }[] {
  if (b.kind === "cx") {
    const out: { partType: "lockChip" | "mainBlade" | "assistBlade" | "ratchet" | "bit"; name: string }[] = [
      { partType: "lockChip", name: b.lockChip },
      { partType: "mainBlade", name: b.mainBlade },
      { partType: "ratchet", name: b.ratchet },
      { partType: "bit", name: b.bit },
    ];
    if (b.assistBlade) out.push({ partType: "assistBlade", name: b.assistBlade });
    return out;
  }
  return [
    { partType: "blade", name: b.blade },
    { partType: "ratchet", name: b.ratchet },
    { partType: "bit", name: b.bit },
  ];
}
