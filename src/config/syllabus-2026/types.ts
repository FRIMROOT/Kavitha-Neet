export type SyllabusUnitSeed = {
  number: number;
  name: string;
  chapters: Record<string, Record<string, readonly [name: string, ...subtopics: string[]]>>;
};
