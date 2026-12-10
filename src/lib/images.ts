/** URL delle immagini delle parti (manifest locale data/catalog/images.json). */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { normKey } from "../pipeline/catalog";
import type { Build, Generation, PartType } from "../schema/types";

export interface ImageManifest {
  source: string;
  commit: string;
  baseUrl: string;
  blades: Record<string, string>;
  ratchets: Record<string, string>;
  bits: Record<string, string>;
  icons: Record<string, string>;
}

export interface ComboImages {
  /** Immagine principale: blade (BX/UX) o main blade (CX). */
  blade: string | null;
  /** Icona piccola: lock chip per le CX, icona di generazione per BX/UX. */
  badge: string | null;
  ratchet: string | null;
  bit: string | null;
}

export class Images {
  constructor(private readonly m: ImageManifest | null) {}

  static load(path = join("data", "catalog", "images.json")): Images {
    return new Images(existsSync(path) ? (JSON.parse(readFileSync(path, "utf8")) as ImageManifest) : null);
  }

  get credit(): string | null {
    return this.m ? `Immagini: ${this.m.source.replace("https://github.com/", "")}` : null;
  }

  private url(path: string | undefined): string | null {
    if (!this.m || !path) return null;
    return this.m.baseUrl + path.split("/").map(encodeURIComponent).join("/");
  }

  blade(name: string): string | null {
    if (!this.m) return null;
    const words = name.split(/\s+/);
    // "Hover Wyvern" e "Wyvern Hover" puntano alla stessa immagine
    return this.url(this.m.blades[normKey(name)] ?? this.m.blades[normKey([...words].reverse().join(""))]);
  }

  ratchet(name: string): string | null {
    return this.url(this.m?.ratchets[name.toUpperCase()]);
  }

  bit(name: string): string | null {
    // La WBO scrive "Disk", il database immagini "Disc"
    return this.url(this.m?.bits[normKey(name)] ?? this.m?.bits[normKey(name.replace(/disk/i, "Disc"))]);
  }

  generation(gen: Generation): string | null {
    return this.url(this.m?.icons[gen]);
  }

  part(type: PartType, name: string): string | null {
    if (type === "ratchet") return this.ratchet(name);
    if (type === "bit") return this.bit(name);
    return this.blade(name);
  }

  combo(b: Build): ComboImages {
    if (b.kind === "cx") {
      return { blade: this.blade(b.mainBlade), badge: this.blade(b.lockChip) ?? this.generation("CX"), ratchet: this.ratchet(b.ratchet), bit: this.bit(b.bit) };
    }
    return { blade: this.blade(b.blade), badge: this.generation(b.generation), ratchet: this.ratchet(b.ratchet), bit: this.bit(b.bit) };
  }
}
