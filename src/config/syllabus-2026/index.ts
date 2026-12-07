import { BIOLOGY_UNITS } from "./biology";
import { CHEMISTRY_UNITS } from "./chemistry";
import { PHYSICS_UNITS } from "./physics";
import type { SyllabusUnitSeed } from "./types";

export const OFFICIAL_SYLLABUS = {
  id: "NEET_UG_2026_v2",
  examYear: 2026,
  publishedAt: "2025-12-22",
  reviewedAt: "2026-12-07",
  sourcePage: "https://neet.nta.nic.in/document/syllabus-for-neet-ug-2026-examination/",
  sourcePdf: "https://cdnbbsr.s3waas.gov.in/s37bc1ec1d9c3426357e69acd5bf320061/uploads/2026/01/202601081066816297.pdf",
} as const;

const SUBJECT_UNITS = [
  { code: "phy", officialSubject: "Physics", units: PHYSICS_UNITS },
  { code: "chem", officialSubject: "Chemistry", units: CHEMISTRY_UNITS },
  { code: "bio", officialSubject: "Biology", units: BIOLOGY_UNITS },
] as const satisfies ReadonlyArray<{ code: string; officialSubject: string; units: SyllabusUnitSeed[] }>;

export const OFFICIAL_UNITS = SUBJECT_UNITS.flatMap(({ code, officialSubject, units }) =>
  units.map(({ number, name, chapters }) => ({
    id: `${code}-${number}`,
    officialSubject,
    number,
    name,
    chapterIds: Object.keys(chapters),
  }))
);

function subtopicSlug(name: string) {
  return name.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

type TopicMapping = {
  id: string;
  chapterId: string;
  unitId: string;
  name: string;
  subtopics: Array<{ id: string; name: string }>;
};

export const OFFICIAL_TOPICS: TopicMapping[] = SUBJECT_UNITS.flatMap(({ code, units }) =>
  units.flatMap(({ number, chapters }) =>
    Object.entries(chapters).flatMap(([chapterId, topics]) =>
      Object.entries(topics).map(([key, [name, ...subtopics]]) => {
        const unitId = `${code}-${number}`;
        const id = `${unitId}-${key}`;
        return {
          id, chapterId, unitId, name,
          subtopics: subtopics.map((label) => ({ id: `${id}-${subtopicSlug(label)}`, name: label })),
        };
      })
    )
  )
);

export const OFFICIAL_SCOPE_NOTES: Readonly<Record<string, string>> = {
  "phy-8": "The published thermal syllabus stops at reversible and irreversible processes. Heat engines and Carnot cycles are outside this training scope.",
  "phy-12": "Metre and Wheatstone bridges are covered. Potentiometers are outside this training scope.",
  "phy-18": "Nuclear binding, fission and fusion are covered. Radioactive decay kinetics are outside this training scope.",
  "chem-8": "Qualitative collision theory for bimolecular gas reactions. Derivations and second-order rate equations are outside this training scope.",
  "chem-10": "Cover only general trends and first-member anomalies for groups 13–18.",
  "chem-20": "Qualitative salt analysis excludes insoluble salts.",
  "bio-2": "The NTA PDF pairs 'insect' with 'Frog'. This mapping follows the named animal and treats the listed systems briefly. Keep this source wording flagged when revising the mapping.",
  "bio-5": "Animal respiratory organs are recall only. Named disorders are brief. Human digestion and absorption are outside this unit.",
};
