"""Nomi di blade e bit di Beyblade X, con alias e abbreviazioni usati nel thread WBO.

Se esce una parte nuova e il bot non la riconosce, basta aggiungerla qui.
Le blade sconosciute scritte in CamelCase (es. "NuovaBlade") vengono comunque
riconosciute; le bit sconosciute vengono mostrate così come sono scritte.
"""
import re

# Nome visualizzato (versione Takara Tomy)
BLADES = [
    # BX
    "Dran Sword", "Hells Scythe", "Wizard Arrow", "Knight Shield", "Knight Lance",
    "Shark Edge", "Leon Claw", "Viper Tail", "Rhino Horn", "Dran Dagger", "Hells Chain",
    "Phoenix Wing", "Wyvern Gale", "Unicorn Sting", "Sphinx Cowl", "Tyranno Beat",
    "Weiss Tiger", "Cobalt Dragoon", "Cobalt Drake", "Black Shell", "Phoenix Feather",
    "Crimson Garuda", "Talon Ptera", "Roar Tyranno", "Savage Bear", "Bite Croc",
    "Knife Shinobi", "Keel Shark", "Whale Wave", "Gill Shark", "Driger Slash",
    "Dragoon Storm", "Dranzer Spiral", "Tricera Press", "Samurai Calibur", "Bear Scratch",
    "Yell Kong", "Steel Samurai", "Tusk Mammoth", "Croc Crunch", "Shelter Drake",
    "Ptera Swing", "Mammoth Tusk", "Orochi Cluster", "Hells Hammer",
    # UX
    "Dran Buster", "Wizard Rod", "Shinobi Shadow", "Leon Crest", "Phoenix Rudder",
    "Silver Wolf", "Samurai Saber", "Knight Mail", "Impact Drake", "Ghost Circle",
    "Golem Rock", "Scorpio Spear", "Shark Scale", "Meteor Dragoon", "Mummy Curse",
    "Clock Mirage", "Hover Wyvern", "Aero Pegasus",
    # CX
    "Dran Brave", "Wizard Arc", "Perseus Dark", "Hells Reaper", "Fox Brush",
    "Pegasus Blast", "Sol Eclipse", "Wolf Hunt", "Emperor Might", "Phoenix Flare",
    "Valkyrie Blast", "Sol Blast", "Emperor Blast", "Phoenix Blast", "Perseus Blast",
    "Cerberus Flame", "Whale Flame", "Bahamut Blitz", "Knight Fortress", "Ragna Rage",
]

# Alias (nomi Hasbro, inversioni, errori comuni) -> nome visualizzato
BLADE_ALIASES = {
    "Sword Dran": "Dran Sword", "Scythe Incendio": "Hells Scythe", "Arrow Wizard": "Wizard Arrow",
    "Soar Phoenix": "Phoenix Wing", "Sterling Wolf": "Silver Wolf", "Beat Tyranno": "Tyranno Beat",
    "Tyrano Beat": "Tyranno Beat", "TyrannoBeat": "Tyranno Beat", "Wyvern Hover": "Hover Wyvern",
    "Colbalt Dragoon": "Cobalt Dragoon", "Dagger Dran": "Dran Dagger", "Chain Incendio": "Hells Chain",
    "Lance Knight": "Knight Lance", "Shield Knight": "Knight Shield", "Tail Viper": "Viper Tail",
    "Horn Rhino": "Rhino Horn", "Claw Leon": "Leon Claw", "Edge Shark": "Shark Edge",
    "Buster Dran": "Dran Buster", "Rod Wizard": "Wizard Rod", "Mail Knight": "Knight Mail",
    "Scale Shark": "Shark Scale", "Rock Golem": "Golem Rock", "Spear Scorpio": "Scorpio Spear",
    "Mirage Clock": "Clock Mirage", "Pegasus Aero": "Aero Pegasus", "Saber Samurai": "Samurai Saber",
    "Hammer Incendio": "Hells Hammer", "Sting Unicorn": "Unicorn Sting", "Gale Wyvern": "Wyvern Gale",
    "Tiger Weiss": "Weiss Tiger", "Dragoon Cobalt": "Cobalt Dragoon",
}

# Bit: nome completo -> abbreviazione
BITS = {
    "Flat": "F", "Ball": "B", "Needle": "N", "High Needle": "HN", "Low Flat": "LF",
    "Taper": "T", "High Taper": "HT", "Point": "P", "Orb": "O", "Low Orb": "LO",
    "Rush": "R", "Low Rush": "LR", "Hexa": "H", "Spike": "S", "Gear Flat": "GF",
    "Gear Ball": "GB", "Gear Point": "GP", "Gear Needle": "GN", "Accel": "A",
    "Rubber Accel": "RA", "Unite": "U", "Cyclone": "C", "Dot": "D", "Glide": "G",
    "Elevate": "E", "Kick": "K", "Level": "L", "Quake": "Q", "Disc Ball": "DB",
    "Free Ball": "FB", "Bound Spike": "BS", "Wedge": "W", "Merge": "M", "Vortex": "V",
    "Under Needle": "UN", "Jolt": "J", "Trans Point": "TP", "Zap": "Z", "Ignition": "I",
    "Operate": "OP", "Turbo": "TB", "Metal Needle": "MN", "Low Taper": "LT",
}


def norm(text: str) -> str:
    """Normalizza un nome: solo lettere, minuscolo."""
    return re.sub(r"[^a-z]", "", text.lower())


# Indici di ricerca
BLADE_INDEX: dict[str, str] = {norm(b): b for b in BLADES}
BLADE_INDEX.update({norm(alias): real for alias, real in BLADE_ALIASES.items()})

BIT_FULL_INDEX: dict[str, str] = {norm(name): name for name in BITS}
BIT_ABBR_INDEX: dict[str, str] = {abbr: name for name, abbr in BITS.items()}
