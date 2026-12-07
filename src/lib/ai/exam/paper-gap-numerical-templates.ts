import type { NumericalTemplate } from "./numerical-templates";

const rounded = (value: number) => Number(value.toFixed(3));

export const PAPER_GAP_TEMPLATES: NumericalTemplate[] = [
  {
    id: "cardiac-output-over-time", chapterId: "zoo_11_human_physiology_1", topicId: "bio-5-circulation", level: 3,
    build(index) {
      const pulse = 72 + 4 * index;
      const stroke = 75;
      const volume = pulse * stroke * 3 / 1000;
      return {
        stem: `An idealized heart has an end-diastolic volume of 120 mL and an end-systolic volume of 45 mL. Its pulse is ${pulse} beats per minute. At a steady rate, what volume passes through the left ventricle into the aorta in three minutes?`,
        answer: volume, unit: "L",
        explanation: `Stroke volume is 120 − 45 = 75 mL. Output over three minutes is ${pulse} × 75 × 3 mL, or ${volume} L.`,
        distractors: [
          { value: pulse * 120 * 3 / 1000, reason: "This treats the filled ventricular volume as the ejected volume." },
          { value: pulse * 45 * 3 / 1000, reason: "This uses the volume remaining after systole as stroke volume." },
          { value: pulse * stroke / 1000, reason: "This reports the output for only one minute." },
        ],
      };
    },
  },
  {
    id: "blood-component-ratio", chapterId: "zoo_11_human_physiology_1", topicId: "bio-5-circulation", level: 3,
    build(index) {
      const packed = 36 + 2 * index;
      const answer = rounded((100 - packed) / packed);
      return {
        stem: `A textbook blood sample separates into a packed red-cell fraction of ${packed}% and a plasma fraction. For this estimate take the buffy coat volume as negligible. What is the ratio of plasma volume to packed red-cell volume? Round to three decimals.`,
        answer, unit: "(ratio)",
        explanation: `The plasma fraction is ${100 - packed}%. The requested ratio is ${100 - packed} divided by ${packed}, or ${answer}.`,
        distractors: [
          { value: rounded(packed / (100 - packed)), reason: "This is the reverse ratio." },
          { value: rounded((100 - packed) / 100), reason: "This compares plasma with whole blood instead of packed cells." },
          { value: rounded(100 / packed), reason: "The numerator includes whole blood rather than plasma alone." },
        ],
      };
    },
  },
  {
    id: "filtration-and-water-reabsorption", chapterId: "zoo_11_human_physiology_1", topicId: "bio-5-excretion", level: 3,
    build(index) {
      const rate = 100 + index * 5;
      const fraction = 0.99;
      const answer = rounded(rate * 1440 * (1 - fraction) / 1000);
      return {
        stem: `In a simplified renal calculation, both kidneys together form ${rate} mL of filtrate per minute and reabsorb 99% of its water. Ignore changes over time. How many liters of water remain in urine over 24 hours?`,
        answer, unit: "L",
        explanation: `Daily filtrate is ${rate} × 1440 mL. The unreabsorbed fraction is 0.01, so urine contains ${answer} L of water.`,
        distractors: [
          { value: rounded(rate * 1440 / 1000), reason: "This equates the entire filtrate to urine." },
          { value: rounded(rate * 1440 * fraction / 1000), reason: "This is the quantity reabsorbed, not the unreabsorbed volume." },
          { value: rounded(rate * 720 * (1 - fraction) / 1000), reason: "This treats the 24-hour interval as 12 hours." },
        ],
      };
    },
  },
  {
    id: "net-renal-solute-reabsorption", chapterId: "zoo_11_human_physiology_1", topicId: "bio-5-excretion", level: 4,
    build(index) {
      const concentration = 2 + index / 2;
      const excretedPerMinute = 4 + index;
      const filteredPerMinute = 100 * concentration;
      return {
        stem: `An idealized kidney filters freely dissolved solute X at 100 mL/min. Plasma contains ${concentration} mg/mL of X. Urine flows at 2 mL/min with ${excretedPerMinute / 2} mg/mL of X. Assume no secretion or production of X in the tubule. How much X is reabsorbed over five minutes?`,
        answer: 5 * (filteredPerMinute - excretedPerMinute), unit: "mg",
        explanation: `Filtered load equals filtration rate times plasma concentration, ${filteredPerMinute} mg/min. Urinary excretion is urine rate times urine concentration, ${excretedPerMinute} mg/min. The remaining difference is reabsorbed, totaling ${5 * (filteredPerMinute - excretedPerMinute)} mg in five minutes.`,
        distractors: [
          { value: 5 * filteredPerMinute, reason: "This ignores the solute lost in urine." },
          { value: 5 * excretedPerMinute, reason: "This is the amount excreted rather than the amount reabsorbed." },
          { value: filteredPerMinute - excretedPerMinute, reason: "This is the net amount reabsorbed per minute rather than over five minutes." },
        ],
      };
    },
  },
  {
    id: "same-minute-ventilation", chapterId: "zoo_11_human_physiology_1", topicId: "bio-5-breathing", level: 3,
    build(index) {
      const shallowRate = 18 + 2 * index;
      const deepRate = shallowRate / 2;
      const improvement = 100 * deepRate;
      return {
        stem: `Two idealized breathing patterns have the same total minute ventilation. One uses ${shallowRate} breaths/min at a tidal volume of 300 mL, and the other uses ${deepRate} breaths/min at 600 mL. If anatomical dead space is 100 mL per breath for both, how much higher is alveolar ventilation with the slower pattern?`,
        answer: improvement, unit: "mL/min",
        explanation: `Fast breathing delivers (300 − 100) × ${shallowRate} mL/min to the alveoli. Slow breathing delivers (600 − 100) × ${deepRate} mL/min. Their difference is ${improvement} mL/min.`,
        distractors: [
          { value: 0, reason: "Equal total ventilation does not imply equal alveolar ventilation." },
          { value: 2 * improvement, reason: "This subtracts dead-space ventilation in the fast pattern without allowing for dead space in the slow pattern." },
          { value: 3 * improvement, reason: "This uses the tidal-volume difference without comparing the two breathing rates." },
        ],
      };
    },
  },
  {
    id: "respiratory-quotient-from-rates", chapterId: "bot_11_plant_physiology", topicId: "bio-4-respiration", level: 3,
    build(index) {
      const oxygen = 40 + 10 * index;
      const dioxide = 30 + 5 * index;
      const answer = rounded(dioxide / oxygen);
      return {
        stem: `During steady aerobic respiration, an isolated plant tissue consumes ${oxygen} mL O₂ and releases ${dioxide} mL CO₂ per hour at the same temperature and pressure. What is its respiratory quotient, rounded to three decimals?`,
        answer, unit: "(ratio)",
        explanation: `Respiratory quotient is CO₂ evolved divided by O₂ consumed. The volumes are comparable at the same temperature and pressure, so RQ = ${dioxide}/${oxygen} ≈ ${answer}.`,
        distractors: [
          { value: rounded(oxygen / dioxide), reason: "This reverses the ratio." },
          { value: rounded(dioxide / (dioxide + oxygen)), reason: "This divides by total gas volumes rather than oxygen uptake." },
          { value: 1, reason: "A fixed RQ of 1 ignores the measured volumes." },
        ],
      };
    },
  },
  {
    id: "hardy-weinberg-carrier-count", chapterId: "zoo_12_evolution_health", topicId: "bio-7-evolution", level: 3,
    build(index) {
      const numerator = index + 2;
      const q = numerator / 10;
      const homozygousPercent = Math.round(100 * q * q);
      return {
        stem: `In a modeled diploid population at Hardy–Weinberg equilibrium, ${homozygousPercent}% of individuals display an autosomal recessive phenotype. Among 1000 individuals, how many are expected to be heterozygous?`,
        answer: 20 * numerator * (10 - numerator), unit: "individuals",
        explanation: `The recessive phenotype has frequency q² = ${homozygousPercent}%. Hence q = ${q} and p = ${1 - q}. The heterozygous frequency is 2pq, which gives ${20 * numerator * (10 - numerator)} of 1000.`,
        distractors: [
          { value: 10 * homozygousPercent, reason: "This counts homozygous recessive individuals, not carriers." },
          { value: 40 * numerator * (10 - numerator), reason: "This counts each of the two heterozygous parental combinations twice." },
          { value: 10 * (100 - homozygousPercent), reason: "This includes homozygous dominant individuals as well as carriers." },
        ],
      };
    },
  },
  {
    id: "axonal-conduction-time", chapterId: "zoo_11_human_physiology_2", topicId: "bio-5-neural", level: 3,
    build(index) {
      const fast = 30 + 5 * index;
      const slow = 10;
      return {
        stem: `In a simplified reflex pathway, an impulse travels 24 cm along a sensory axon at ${fast} m/s and 12 cm along a motor axon at ${slow} m/s. There is also a 2 ms synaptic delay. Ignore all other delays. What is the total signal transmission time, rounded to three decimals?`,
        answer: rounded(240 / fast + 12 + 2), unit: "ms",
        explanation: `Convert the distances to meters and compute time for each segment. Sensory travel takes ${rounded(240 / fast)} ms and motor travel takes 12 ms. Add 2 ms to obtain ${rounded(240 / fast + 14)} ms.`,
        distractors: [
          { value: rounded(240 / fast + 12), reason: "This excludes the synaptic delay." },
          { value: rounded(360 / fast + 2), reason: "This assumes both axons conduct at the sensory axon speed." },
          { value: 38, reason: "This assumes both axons conduct at the slower motor axon speed." },
        ],
      };
    },
  },
  {
    id: "cardiac-output-and-oxygen-difference", chapterId: "zoo_11_human_physiology_1", topicId: "bio-5-circulation", level: 4,
    build(index) {
      const rate = 60 + 10 * index;
      const delta = 5 + index / 2;
      const output = rate * 70;
      return {
        stem: `In a textbook steady circulation model, end-diastolic and end-systolic volumes are 120 and 50 mL, with a heart rate of ${rate}/min. Arterial blood contains 20 mL oxygen per 100 mL blood and returning venous blood contains ${20 - delta} mL per 100 mL. What volume of oxygen is transferred from systemic blood to tissues each minute?`,
        answer: output * delta / 100, unit: "mL/min",
        explanation: `Stroke volume is 70 mL, and cardiac output is ${output} mL blood/min. Blood loses ${delta} mL O₂ per 100 mL as it passes the tissues, so oxygen transfer is ${output * delta / 100} mL/min.`,
        distractors: [
          { value: output / 5, reason: "This counts all arterial oxygen, including the part still present in venous blood." },
          { value: rate * 120 * delta / 100, reason: "This falsely treats the end-diastolic volume as the amount ejected per beat." },
          { value: 70 * delta / 100, reason: "This gives oxygen transfer per beat rather than per minute." },
        ],
      };
    },
  },
];
