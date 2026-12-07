import type { NumericalTemplate } from "./numerical-templates";

export const EXPANDED_NUMERICAL_TEMPLATES: NumericalTemplate[] = [
  {
    id: "mass-to-grams", chapterId: "phy_11_units_measurements", topicId: "phy-1-units", level: 1,
    build(index) {
      const mass = 12 + 3 * index;
      return {
        stem: `A balance displays a mass of ${mass} mg. What is that reading in grams?`,
        answer: mass / 1000, unit: "g",
        explanation: `The prefix milli means one thousandth, so ${mass} mg is ${mass} ÷ 1000 = ${mass / 1000} g.`,
        distractors: [
          { value: mass / 100, reason: "This divides by 100 instead of 1000." },
          { value: mass, reason: "This retains the milligram's numeric value with the wrong unit." },
          { value: mass * 1000, reason: "This converts in the opposite direction." },
        ],
      };
    },
  },
  {
    id: "opposing-forces", chapterId: "phy_11_laws_of_motion", topicId: "phy-3-newton", level: 2,
    build(index) {
      const mass = 3 + index;
      const pull = (6 + index) * mass;
      const opposite = 2 * mass;
      return {
        stem: `A ${mass} kg block on a frictionless surface is pulled east with ${pull} N and west with ${opposite} N. What is the magnitude of its acceleration?`,
        answer: 4 + index, unit: "m/s²",
        explanation: `Opposite forces subtract. The net force is ${pull} − ${opposite} = ${pull - opposite} N east. Dividing by ${mass} kg gives ${4 + index} m/s² east.`,
        distractors: [
          { value: 8 + index, reason: "This adds the opposing forces as though they act in the same direction." },
          { value: 6 + index, reason: "This ignores the westward force." },
          { value: 2, reason: "This uses only the westward force." },
        ],
      };
    },
  },
  {
    id: "isolated-series-capacitors", chapterId: "phy_12_electrostatics", topicId: "phy-11-capacitors", level: 5,
    build(index) {
      const capacitance = 3 * (index + 1);
      const voltage = 6 + 3 * index;
      const initial = capacitance * voltage ** 2 / 3;
      const loss = 2 * initial / 3;
      return {
        stem: `Two ideal capacitors of ${capacitance} μF and ${2 * capacitance} μF are connected in series and charged by a ${voltage} V battery. The battery is disconnected with the original series connection intact. An uncharged ${4 * capacitance / 3} μF capacitor is placed across the outer terminals. After equilibrium, how much electrostatic energy has been dissipated in the connecting circuit?`,
        answer: loss, unit: "μJ",
        explanation: `The series equivalent is ${2 * capacitance / 3} μF. Initial energy is ${initial} μJ. Adding the uncharged capacitor in parallel gives ${2 * capacitance} μF. Terminal charge is conserved, so final voltage is ${voltage / 3} V. Final energy is ${initial / 3} μJ, giving a loss of ${loss} μJ.`,
        distractors: [
          { value: initial, reason: "This neglects the energy stored after redistribution." },
          { value: initial / 3, reason: "This is the final stored energy, not the energy lost." },
          { value: 8 * initial / 9, reason: "This uses the voltage-squared ratio without accounting for the increased equivalent capacitance." },
        ],
      };
    },
  },
  {
    id: "mass-from-moles", chapterId: "chem_11_mole_atomic", topicId: "chem-1-quantities", level: 1,
    build(index) {
      const moles = (index + 1) / 4;
      const mass = 44 * moles;
      return {
        stem: `Carbon dioxide has a molar mass of 44 g/mol. What mass contains ${moles} mol of carbon dioxide?`,
        answer: mass, unit: "g",
        explanation: `Mass equals amount times molar mass. Here, ${moles} × 44 = ${mass} g.`,
        distractors: [
          { value: mass / 2, reason: "This uses 22 g/mol instead of the stated molar mass." },
          { value: mass * 2, reason: "This doubles the stated number of moles." },
          { value: mass * 3, reason: "Counting atoms within each molecule cannot multiply the molecular molar mass." },
        ],
      };
    },
  },
  {
    id: "weighted-isotope-mass", chapterId: "chem_11_mole_atomic", topicId: "chem-1-matter", level: 2,
    build(index) {
      const light = 20 + 2 * index;
      const heavy = light + 4;
      return {
        stem: `An element has two isotopes with masses ${light} u and ${heavy} u. In a sample the lighter isotope forms 75% of the atoms. What is the average atomic mass of the sample?`,
        answer: light + 1, unit: "u",
        explanation: `Use abundances as weights: 0.75 × ${light} + 0.25 × ${heavy} = ${light + 1} u. The more abundant lighter isotope pulls the mean below the midpoint.`,
        distractors: [
          { value: light, reason: "This ignores the heavier isotope entirely." },
          { value: light + 2, reason: "This assumes equal isotope abundances." },
          { value: light + 3, reason: "This assigns the 75% abundance to the heavier isotope." },
        ],
      };
    },
  },
  {
    id: "precipitate-percentage-yield", chapterId: "chem_11_mole_atomic", topicId: "chem-1-quantities", level: 4,
    build(index) {
      const soluteMillimoles = 10 * (index + 1);
      const actualMass = soluteMillimoles * 0.144 * 0.75;
      const recorded = Number(actualMass.toFixed(3));
      return {
        stem: `Solutions contain ${soluteMillimoles} mmol of silver nitrate and ${2 * soluteMillimoles} mmol of sodium chloride. They react 1:1 to precipitate silver chloride. Its molar mass is rounded to 144 g/mol for this problem. The dry precipitate recovered weighs ${recorded} g. What percentage of the theoretical precipitate was recovered?`,
        answer: 75, unit: "%",
        explanation: `Silver nitrate is the limiting reagent. The theoretical AgCl mass is ${soluteMillimoles} mmol × 0.144 g/mmol = ${Number((soluteMillimoles * .144).toFixed(3))} g. Divide ${recorded} g by this mass and multiply by 100 to obtain 75%.`,
        distractors: [
          { value: 37.5, reason: "This incorrectly uses the excess sodium chloride as the limiting reagent." },
          { value: 25, reason: "This is the percentage lost, not recovered." },
          { value: 100, reason: "This assumes complete recovery, despite the measured precipitate mass." },
        ],
      };
    },
  },
  {
    id: "buffer-after-neutralization", chapterId: "chem_11_thermodynamics_equilibrium", topicId: "chem-6-ionic", level: 3,
    build(index) {
      const acidMmol = 24;
      const baseMmol = 12;
      const addMmol = 2 + 2 * index;
      const phChange = Number(Math.log10((baseMmol + addMmol) / (acidMmol - addMmol)).toFixed(3));
      return {
        stem: `A 100 mL buffer contains 0.24 M weak acid HA and 0.12 M sodium salt NaA. Add ${addMmol} mmol of strong base to the buffer, then dilute the mixture to 200 mL. Assume quantitative neutralization and ideal buffer behavior. What is the resulting value of pH minus pKa, rounded to three decimals if necessary?`,
        answer: phChange, unit: "pH units",
        explanation: `The initial amounts are 24 mmol HA and 12 mmol A⁻. Strong base consumes ${addMmol} mmol HA and adds the same amount of A⁻, leaving ${acidMmol - addMmol} mmol HA and ${baseMmol + addMmol} mmol A⁻. Dilution changes both concentrations by the same factor. Taking log₁₀ of ${baseMmol + addMmol}/${acidMmol - addMmol} gives ${phChange}.`,
        distractors: [
          { value: -0.301, reason: "This uses the initial base-to-acid ratio and ignores neutralization." },
          { value: Number((phChange + Math.log10(2)).toFixed(3)), reason: "This treats the dilution as if it halved only the acid concentration." },
          { value: Number(Math.log10(baseMmol / (acidMmol - addMmol)).toFixed(3)), reason: "This subtracts neutralized acid without adding the resulting conjugate base." },
        ],
      };
    },
  },
  {
    id: "microspore-count", chapterId: "bot_12_plant_reproduction", topicId: "bio-6-flowering", level: 1,
    build(index) {
      const cells = 5 + 3 * index;
      return {
        stem: `If ${cells} pollen mother cells of a flowering plant complete meiosis, how many haploid microspores are produced before any degeneration?`,
        answer: 4 * cells, unit: "microspores",
        explanation: `Each pollen mother cell produces a tetrad of four haploid microspores, so ${cells} × 4 = ${4 * cells}.`,
        distractors: [
          { value: cells, reason: "This counts mother cells, not their meiotic products." },
          { value: 2 * cells, reason: "This stops after the first meiotic division." },
          { value: 8 * cells, reason: "This incorrectly assumes a third division in formation of the tetrad." },
        ],
      };
    },
  },
  {
    id: "triploid-endosperm", chapterId: "bot_12_plant_reproduction", topicId: "bio-6-flowering", level: 2,
    build(index) {
      const n = 6 + index;
      return {
        stem: `The diploid chromosome count of a flowering plant is ${n * 2}. In normal double fertilization, how many chromosomes are in the primary endosperm nucleus immediately after triple fusion?`,
        answer: n * 3, unit: "chromosomes",
        explanation: `Each male gamete and each of the two polar nuclei contains ${n} chromosomes. Fusion of those three haploid nuclei produces ${n * 3} chromosomes.`,
        distractors: [
          { value: n, reason: "This is the chromosome number of one of the participating nuclei." },
          { value: n * 2, reason: "This is the chromosome number of the zygote, not the endosperm nucleus." },
          { value: n * 4, reason: "This counts four haploid sets rather than the three that participate." },
        ],
      };
    },
  },
  {
    id: "plant-testcross-linkage", chapterId: "bot_12_genetics_molecular", topicId: "bio-7-inheritance", level: 4,
    build(index) {
      const recombinant = 60 + 20 * index;
      const total = 1000;
      const testTotal = 2000;
      return {
        stem: `A testcross of phase-known heterozygous plants yields ${total} progeny. Of these, ${recombinant / 2} show one recombinant phenotype and ${recombinant / 2} show the reciprocal recombinant phenotype. Assume the same recombination frequency and equal recovery of reciprocal classes. How many progeny of just one specified recombinant phenotype are expected in a repeat with ${testTotal} progeny?`,
        answer: recombinant, unit: "progeny",
        explanation: `Both recombinant classes total ${recombinant} ÷ ${total}, which is the recombinant fraction. Only one of two reciprocal classes is requested, so multiply that fraction by one half and by ${testTotal}. The expected count is ${recombinant}.`,
        distractors: [
          { value: recombinant * 2, reason: "This counts both reciprocal recombinant classes." },
          { value: recombinant / 2, reason: "This reports the observed single-class count before scaling the sample size." },
          { value: testTotal - recombinant, reason: "This counts all other outcomes, including the opposite recombinant class and parental classes." },
        ],
      };
    },
  },
  {
    id: "linked-loci-plus-independent-marker", chapterId: "bot_12_genetics_molecular", topicId: "bio-7-inheritance", level: 5,
    build(index) {
      const recombinantPercent = 10 + 4 * index;
      const total = 800;
      return {
        stem: `A plant heterozygous for linked loci in coupling phase AB/ab is also Dd at an independent locus. It is testcrossed with ab/ab dd. The AB loci show ${recombinantPercent}% recombination. A seed marker allows collection of only the dd offspring, leaving ${total} such offspring. Assuming independent segregation at D and equal recovery of reciprocal recombinant classes, how many collected offspring are expected to carry the recombinant Ab haplotype from the heterozygote?`,
        answer: 4 * recombinantPercent, unit: "offspring",
        explanation: `Coupling phase gives parental AB and ab, recombinant Ab and aB. Recombination is ${recombinantPercent}%, so Ab alone is ${recombinantPercent / 2}%. The independent D locus means selecting dd does not change that fraction. Of ${total} already-selected dd offspring, ${recombinantPercent / 2}% = ${4 * recombinantPercent} carry Ab.`,
        distractors: [
          { value: 8 * recombinantPercent, reason: "This uses the fraction of both recombinant classes." },
          { value: 2 * recombinantPercent, reason: "This incorrectly multiplies by the probability of dd a second time." },
          { value: 4 * (100 - recombinantPercent), reason: "This uses the probability of one parental haplotype instead of a recombinant." },
        ],
      };
    },
  },
  {
    id: "minute-ventilation", chapterId: "zoo_11_human_physiology_1", topicId: "bio-5-breathing", level: 1,
    build(index) {
      const breaths = 10 + index;
      const tidal = 450;
      return {
        stem: `In a physiology calculation, tidal volume is ${tidal} mL and breathing frequency is ${breaths} breaths per minute. What is the total volume entering the respiratory tract per minute?`,
        answer: tidal * breaths, unit: "mL/min",
        explanation: `Total minute ventilation is tidal volume times breaths per minute: ${tidal} × ${breaths} = ${tidal * breaths} mL/min.`,
        distractors: [
          { value: tidal, reason: "This is the volume per breath, not per minute." },
          { value: (tidal - 150) * breaths, reason: "This subtracts an assumed dead space and gives a different quantity." },
          { value: tidal * breaths * 2, reason: "Counting exhaled air too would double-count each measured breath." },
        ],
      };
    },
  },
  {
    id: "cardiac-stroke-volume", chapterId: "zoo_11_human_physiology_1", topicId: "bio-5-circulation", level: 2,
    build(index) {
      const filled = 120 + 5 * index;
      const left = 50;
      return {
        stem: `In a textbook cardiac cycle, the left ventricle contains ${filled} mL at the end of filling and ${left} mL at the end of contraction. What is the volume ejected on that beat?`,
        answer: filled - left, unit: "mL",
        explanation: `Stroke volume is the end-diastolic volume minus the end-systolic volume: ${filled} − ${left} = ${filled - left} mL.`,
        distractors: [
          { value: filled, reason: "This assumes the ventricle empties completely." },
          { value: left, reason: "This is the volume remaining after contraction." },
          { value: filled + left, reason: "The retained volume must be subtracted, not added." },
        ],
      };
    },
  },
  {
    id: "ventilation-and-cardiac-output", chapterId: "zoo_11_human_physiology_1", topicId: "bio-5-breathing", level: 5,
    build(index) {
      const breaths = 12 + 2 * index;
      const tidal = 500;
      const deadSpace = 100;
      const stroke = 60;
      const pulse = 80;
      const ratio = breaths / 12;
      const rounded = (value: number) => Number(value.toFixed(3));
      return {
        stem: `In an idealized comparison, a subject breathes ${breaths} times per minute with ${tidal} mL tidal volume and ${deadSpace} mL of anatomical dead space per breath. End-diastolic and end-systolic volumes are 110 mL and 50 mL, respectively, and heart rate is ${pulse}/min. What is the ratio of alveolar ventilation to cardiac output, rounded to three decimals if necessary?`,
        answer: rounded(ratio), unit: "(ratio)",
        explanation: `Alveolar volume per breath is ${tidal} − ${deadSpace} = 400 mL, so alveolar ventilation is ${400 * breaths} mL/min. Stroke volume is 110 − 50 = ${stroke} mL. Cardiac output is ${stroke} × ${pulse} = 4800 mL/min. Their ratio is ${rounded(ratio)}.`,
        distractors: [
          { value: rounded(500 * breaths / 4800), reason: "This uses total ventilation instead of alveolar ventilation." },
          { value: rounded(400 * breaths / 8800), reason: "This uses the filled ventricular volume instead of stroke volume." },
          { value: rounded(100 * breaths / 4800), reason: "This uses dead-space ventilation instead of alveolar ventilation." },
        ],
      };
    },
  },
  {
    id: "collision-friction-spring", chapterId: "phy_11_work_energy_power", topicId: "phy-4-collisions", level: 5,
    build(index) {
      const speed = 8 + 2 * index;
      const distance = 1 + index / 5;
      const kinetic = speed ** 2 / 2;
      const frictionWork = 10 * distance;
      const rounded = (n: number) => Number(n.toFixed(3));
      const compression = (energy: number) => rounded(Math.sqrt(energy / 50));
      return {
        stem: `A 2 kg cart moving at ${speed} m/s collides with a stationary 2 kg cart and the carts stick. They cross a ${distance} m rough strip with coefficient of kinetic friction 0.25, and then compress a spring of stiffness 100 N/m on a smooth section. Take g = 10 m/s². What is the maximum spring compression to three decimal places?`,
        answer: compression(kinetic - frictionWork), unit: "m",
        explanation: `Conservation of momentum gives speed ${speed / 2} m/s immediately after sticking, so kinetic energy is ${kinetic} J. On the strip the friction force is 10 N and its work removes ${frictionWork} J. The remaining ${kinetic - frictionWork} J becomes spring energy, giving ${compression(kinetic - frictionWork)} m.`,
        distractors: [
          { value: compression(kinetic), reason: "This omits the work done against friction on the strip." },
          { value: compression(2 * kinetic - frictionWork), reason: "This assumes kinetic energy was conserved during the sticking collision." },
          { value: compression(kinetic - frictionWork / 2), reason: "This calculates friction using one cart's weight instead of the combined weight." },
        ],
      };
    },
  },
  {
    id: "nernst-to-gibbs", chapterId: "chem_12_solutions_electrochemistry", topicId: "chem-7-cells", level: 5,
    build(index) {
      const Q = [0.01, 0.02, 0.05, 0.1, 0.2, 0.5][index];
      const cellPotential = 1.10 - (0.0592 / 2) * Math.log10(Q);
      const rounded = (n: number) => Number(n.toFixed(1));
      return {
        stem: `At 298 K, a zinc–copper galvanic cell has [Zn²⁺] = ${Q} M and [Cu²⁺] = 1.00 M. Its standard cell voltage is 1.10 V. Use the Nernst factor 0.0592 V and F = 96.5 kC/mol. What is the reaction Gibbs energy change per mole of zinc consumed, to one decimal place?`,
        answer: rounded(-193 * cellPotential), unit: "kJ/mol",
        explanation: `The net reaction oxidizes zinc and reduces copper ions, transferring 2 electrons. Hence Q = ${Q} and E = 1.10 − (0.0592/2) log₁₀(${Q}) ≈ ${cellPotential.toFixed(4)} V. Apply ΔG = −nFE to obtain ${rounded(-193 * cellPotential)} kJ/mol.`,
        distractors: [
          { value: rounded(-193 * 1.10), reason: "This uses the standard voltage even though the concentrations are nonstandard." },
          { value: rounded(-193 * (2.20 - cellPotential)), reason: "This reverses the reaction quotient in the Nernst equation." },
          { value: rounded(193 * cellPotential), reason: "This reverses the sign in the relation between cell voltage and Gibbs energy." },
        ],
      };
    },
  },
  {
    id: "endosperm-marker-copy-number", chapterId: "bot_12_plant_reproduction", topicId: "bio-6-flowering", level: 5,
    build(index) {
      const total = 640 + 80 * index;
      return {
        stem: `Two flowering plants are each BbDd. The B and D loci segregate independently. The egg and both polar nuclei carry the alleles of the same functional megaspore, and the two sperm in each pollen grain carry the same alleles. In ${total} normally double-fertilized seeds, how many are expected to have a Bb embryo, exactly two B copies in endosperm, and a dd embryo?`,
        answer: total / 16, unit: "seeds",
        explanation: `A Bb embryo and two B copies in endosperm require a B-bearing female gametophyte and b-bearing pollen: probability 1/4. A dd embryo requires d from both parents: probability 1/4. Independence of the loci gives 1/16 overall, or ${total / 16} seeds.`,
        distractors: [
          { value: total / 8, reason: "This counts either direction of the B/b cross, although only maternal B gives two B copies in endosperm." },
          { value: total / 4, reason: "This omits the condition on the D locus." },
          { value: total / 32, reason: "This incorrectly treats the second polar nucleus as a separate independent maternal allele draw." },
        ],
      };
    },
  },
  {
    id: "selection-and-random-mating", chapterId: "zoo_12_evolution_health", topicId: "bio-7-evolution", level: 5,
    build(index) {
      const percent = 20 + 5 * index;
      const q = percent / 100;
      const rounded = (n: number) => Number(n.toFixed(3));
      const nextQ = q / (1 + q);
      return {
        stem: `A large modeled animal population starts in Hardy–Weinberg equilibrium with recessive allele a at ${percent}%. All aa individuals fail to reproduce, with equal reproduction by the other genotypes. Survivors mate randomly and no other evolutionary force acts. What percentage of their zygotes are aa, to three decimal places?`,
        answer: rounded(100 * nextQ ** 2), unit: "%",
        explanation: `The survivors have original fraction 1 − q². Their frequency of a is pq/(1 − q²) = q/(1 + q), because only Aa survivors carry a. Random mating pairs two a gametes with probability [q/(1 + q)]², giving ${rounded(100 * nextQ ** 2)}%.`,
        distractors: [
          { value: rounded(100 * q ** 2), reason: "This uses the original Hardy–Weinberg genotype frequency before selection." },
          { value: 0, reason: "This ignores the recessive alleles carried by heterozygous survivors." },
          { value: rounded(100 * nextQ), reason: "This reports a gametic allele frequency, not the frequency of two a alleles together." },
        ],
      };
    },
  },
];
