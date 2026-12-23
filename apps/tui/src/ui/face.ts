/** The app's two sides: one for code, one for everything else. Each starts from its own command. */
export type Face = "anacode" | "attenna";

export const FACES = {
  anacode: { name: "Anacode", command: "anacode" },
  attenna: { name: "Attenna", command: "atn" },
} as const satisfies { readonly [Id in Face]: object };

export const otherFace = (face: Face): Face => (face === "anacode" ? "attenna" : "anacode");
