export const ACQUISITION_SOURCES = [
  "producthunt",
  "alternativeto",
  "uneed",
  "youquhome",
] as const;

export type AcquisitionSource = (typeof ACQUISITION_SOURCES)[number];

const allowedSources = new Set<string>(ACQUISITION_SOURCES);

export const isAcquisitionSource = (
  value: string
): value is AcquisitionSource => allowedSources.has(value);
