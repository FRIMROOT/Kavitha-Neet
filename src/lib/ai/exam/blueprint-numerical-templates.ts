import type { NumericalTemplate } from "./numerical-templates";

const round = (value: number) => Number(value.toFixed(3));

export const BLUEPRINT_NUMERICAL_TEMPLATES: NumericalTemplate[] = [
  { id: "pascal-lift", chapterId: "phy_11_solids_fluids_thermal", topicId: "phy-7-fluid_statics", level: 2, build(i) {
    const force = 30 + 6 * i;
    return { stem: `Two hydraulic pistons at the same elevation are connected by an incompressible fluid. Their cross-sectional areas are 5 cm² and 20 cm². What force appears at the larger piston when ${force} N is applied to the smaller one? Ignore friction and piston weights.`, answer: 4 * force, unit: "N",
      explanation: `Pascal's law gives the same pressure increase at both pistons. Multiply ${force} N by the area ratio 20/5 to obtain ${4 * force} N.`,
      distractors: [{ value: force / 4, reason: "This reverses the area ratio." }, { value: force, reason: "Pressure is transmitted equally, but the forces act over different areas." }, { value: 16 * force, reason: "This squares the area ratio even though areas are already supplied." }] };
  } },
  { id: "tangential-linear-angular-speed", chapterId: "phy_11_rotational_motion", topicId: "phy-5-rotation", level: 2, build(i) {
    const radius = (i + 2) / 10;
    return { stem: `A rigid wheel rotates steadily at 6 rad/s. At a point ${radius} m from its axis, what is the tangential speed?`, answer: round(6 * radius), unit: "m/s",
      explanation: `At the chosen radius, tangential speed is ωr = 6 × ${radius} = ${round(6 * radius)} m/s. All points on the wheel share ω, not v.`,
      distractors: [{ value: 6, reason: "This confuses angular speed with tangential speed." }, { value: round(6 / radius), reason: "This divides by radius instead of multiplying." }, { value: round(6 * radius ** 2), reason: "This uses an extra factor of radius." }] };
  } },
  { id: "vertical-circle-bottom-tension", chapterId: "phy_11_work_energy_power", topicId: "phy-4-conservation", level: 4, build(i) {
    const mass = 2 + i;
    return { stem: `A ${mass} kg mass on a light cord moves in an ideal vertical circle. At the top, its speed is the minimum needed to keep the cord taut. Take g = 10 m/s². What is the cord tension at the bottom on the same revolution?`, answer: 60 * mass, unit: "N",
      explanation: `At the top the minimum speed satisfies v² = gr. Dropping by 2r makes v² at the bottom equal to 5gr by energy conservation. At the bottom T − mg = 5mg, so T = 6mg = ${60 * mass} N.`,
      distractors: [{ value: 50 * mass, reason: "This is the net centripetal force, not the total tension." }, { value: 40 * mass, reason: "This subtracts weight when calculating the upward tension." }, { value: 20 * mass, reason: "This uses the minimum speed at the top again at the bottom." }] };
  } },
  { id: "thin-lenses-in-contact-image", chapterId: "phy_12_optics", topicId: "phy-16-rays", level: 4, build(i) {
    const d = 10 + i * 5;
    return { stem: `Thin lenses of focal lengths +${d} cm and −${2 * d} cm touch in air. A real object is placed ${6 * d} cm in front of the pair. What is the image distance from the lenses? Take positive image distance on the side opposite the object.`, answer: 3 * d, unit: "cm",
      explanation: `Powers add, giving combined focal length ${2 * d} cm. With u = −${6 * d} cm, the thin-lens equation gives 1/v = 1/(2d) − 1/(6d) = 1/(3d). The real image is at +${3 * d} cm.`,
      distractors: [{ value: -3 * d, reason: "This reverses the real image's sign." }, { value: 2 * d, reason: "This gives the focal length of the pair, suitable for an effectively distant object." }, { value: 6 * d / 5, reason: "This ignores the diverging lens and solves using the converging lens alone." }] };
  } },
  { id: "moving-rod-lorentz-balance", chapterId: "phy_12_magnetism_emi", topicId: "phy-14-induction", level: 4, build(i) {
    const speed = 3 + i;
    return { stem: `A conducting rod of length 2 m slides perpendicularly to a uniform 1 T field on smooth rails at ${speed} m/s. The closed circuit has total resistance 4 Ω. Assuming constant speed, what mechanical power must the external pulling force deliver?`, answer: speed ** 2, unit: "W",
      explanation: `Motional emf is Blv = ${2 * speed} V. Current is ${speed / 2} A and the magnetic drag BIl is ${speed} N. At constant speed the external force matches it, so power is ${speed ** 2} W.`,
      distractors: [{ value: speed, reason: "This is the numerical value of the balancing force, not the power." }, { value: 4 * speed ** 2, reason: "This omits division by circuit resistance when relating emf and power." }, { value: speed ** 2 / 2, reason: "This omits the rod-length factor when calculating magnetic drag." }] };
  } },
  { id: "stock-solution-dilution", chapterId: "chem_12_solutions_electrochemistry", topicId: "chem-5-concentrations", level: 2, build(i) {
    const finalVolume = 100 + 25 * i;
    const answer = round(20 / finalVolume);
    return { stem: `A 20 mL aliquot of 1.00 M solution is diluted to a total volume of ${finalVolume} mL, with no loss of solute. What is the final molarity, rounded to three decimals?`, answer, unit: "mol/L",
      explanation: `Dilution conserves moles. Thus C₂ = 1.00 × 20/${finalVolume} = ${answer} mol/L.`,
      distractors: [{ value: round(finalVolume / 20), reason: "This reverses the volume ratio." }, { value: 1, reason: "This ignores the change in volume." }, { value: round(20 / (finalVolume + 20)), reason: "This counts the original aliquot in addition to the stated final volume." }] };
  } },
  { id: "first-order-fraction-in-time", chapterId: "chem_12_solutions_electrochemistry", topicId: "chem-8-models", level: 4, build(i) {
    const time = 20 + 4 * i;
    return { stem: `A first-order reaction lowers the reactant concentration from 0.800 M to 0.200 M in ${time} s. At that instant its solution is diluted to twice its volume. The rate constant is unchanged by dilution. At what total time after the start will the concentration reach 0.0125 M?`, answer: 2.5 * time, unit: "s",
      explanation: `The first change takes two half-lives, so t½ = ${time / 2} s. Dilution gives 0.100 M. Reaching 0.0125 M requires an eightfold decrease, or three more half-lives. Total time is ${time} + 3 × ${time / 2} = ${2.5 * time} s.`,
      distractors: [{ value: 1.5 * time, reason: "This is only the elapsed time after dilution." }, { value: 3 * time, reason: "This ignores dilution and counts four further half-lives starting from 0.200 M." }, { value: 2 * time, reason: "This counts only two further half-lives after dilution." }] };
  } },
  { id: "solubility-threshold-after-dilution", chapterId: "chem_11_thermodynamics_equilibrium", topicId: "chem-6-ionic", level: 4, build(i) {
    const exponent = i + 5;
    const factor = 10 ** -exponent;
    return { stem: `An ideal 1:1 salt AB has Ksp = 4 × 10^−${2 * exponent} at the stated temperature. A solution containing A⁺ at ${4} × 10^−${exponent} M is mixed in equal volume with a solution containing only B⁻. What initial concentration of B⁻ makes the mixture just saturated, before any precipitate forms?`, answer: 4 * factor, unit: "mol/L",
      explanation: `Equal-volume mixing halves each ion concentration. At the threshold, [A⁺] = 2 × 10^−${exponent} M and Ksp = [A⁺][B⁻]. Hence [B⁻] in the mixture is 2 × 10^−${exponent} M and its initial value is 4 × 10^−${exponent} M.`,
      distractors: [{ value: 2 * factor, reason: "This reports the mixed concentration of B⁻ rather than its initial concentration." }, { value: factor, reason: "This ignores dilution of both ions." }, { value: 8 * factor, reason: "This applies one extra factor of two to the inferred concentration before mixing." }] };
  } },
  { id: "dominant-phenotype-testcross", chapterId: "bot_12_genetics_molecular", topicId: "bio-7-inheritance", level: 2, build(i) {
    const count = 180 + 24 * i;
    return { stem: `A pea plant heterozygous for a single completely dominant trait is testcrossed with a homozygous recessive plant. With ordinary Mendelian segregation and no viability difference, how many of ${count} progeny are expected to show the dominant phenotype?`, answer: count / 2, unit: "plants",
      explanation: `The heterozygote contributes either allele equally and the test parent contributes only the recessive allele. Half the progeny are heterozygous and dominant, giving ${count / 2} plants.`,
      distractors: [{ value: count / 4, reason: "This assumes a quarter of progeny show the requested phenotype." }, { value: 3 * count / 4, reason: "This is the dominant expectation for two heterozygous parents, not a testcross." }, { value: count, reason: "This treats the test parent or the heterozygote as though the dominant allele were always transmitted." }] };
  } },
  { id: "net-photosynthesis-with-light-period", chapterId: "bot_11_plant_physiology", topicId: "bio-4-photosynthesis", level: 3, build(i) {
    const rate = 14 + i;
    const net = rate * 8 - 72;
    return { stem: `A plant-tissue model fixes CO₂ at a gross rate of ${rate} μmol/h for 8 hours in light. Respiration releases CO₂ at 3 μmol/h during all 24 hours. No fixation occurs in darkness. What is the net CO₂ uptake over one day?`, answer: net, unit: "μmol",
      explanation: `Gross fixation equals 8 × ${rate} = ${8 * rate} μmol. Subtract respiration over all 24 hours, 24 × 3 = 72 μmol, giving ${net} μmol net uptake.`,
      distractors: [{ value: 8 * rate, reason: "This reports gross fixation only." }, { value: 8 * rate - 24, reason: "This subtracts respiration only during the light period." }, { value: 8 * rate - 48, reason: "This subtracts respiration only during the dark period." }] };
  } },
  { id: "conditional-genotype-in-dihybrid", chapterId: "bot_12_genetics_molecular", topicId: "bio-7-inheritance", level: 4, build(i) {
    const count = 540 + 90 * i;
    return { stem: `In a pea AaBb × AaBb cross, the loci assort independently with complete dominance. An investigator keeps only progeny that show both dominant traits. Of ${count} kept progeny, how many are expected to be heterozygous at exactly one of the two loci?`, answer: 4 * count / 9, unit: "plants",
      explanation: `Within the dominant phenotype of either locus, P(homozygous dominant) = 1/3 and P(heterozygous) = 2/3. Exactly one heterozygous locus is (2/3)(1/3) + (1/3)(2/3) = 4/9, so the expected count is ${4 * count / 9}.`,
      distractors: [{ value: 2 * count / 9, reason: "This counts only one of the two possible loci as the heterozygous one." }, { value: count / 9, reason: "This counts progeny homozygous at both loci." }, { value: count / 4, reason: "This uses an unconditional fraction even though phenotypes were selected first." }] };
  } },
  { id: "ecosystem-energy-after-respiration-and-loss", chapterId: "bot_12_ecology", topicId: "bio-10-ecosystems", level: 3, build(i) {
    const gross = 60000 + 6000 * i;
    const answer = gross * 0.003;
    return { stem: `In a model ecosystem, producers fix ${gross} kJ in a season. Producer respiration consumes 40% of gross fixation. Of the remaining plant production, herbivores consume 50%, incorporate 20% of what they consume into new biomass, and secondary consumers incorporate 5% of that herbivore production. How much energy enters new secondary-consumer biomass?`, answer: round(answer), unit: "kJ",
      explanation: `First take 60% of gross fixation to obtain net producer production. Then apply consumption and both production efficiencies: ${gross} × 0.6 × 0.5 × 0.2 × 0.05 = ${round(answer)} kJ.`,
      distractors: [{ value: round(answer / 0.6), reason: "This applies later efficiencies to gross fixation without subtracting producer respiration." }, { value: round(answer * 2), reason: "This assumes all net producer production is consumed by herbivores." }, { value: round(answer * 20), reason: "This gives herbivore production before secondary-consumer incorporation." }] };
  } },
  { id: "elevated-projectile-impact-speed", chapterId: "phy_11_kinematics", topicId: "phy-2-planar", level: 4, build(i) {
    const vx = 6 + 2 * i;
    const time = 2 + i;
    const height = 5 * time ** 2;
    const speed = round(Math.hypot(vx, 10 * time));
    return { stem: `A ball leaves a level laboratory bench horizontally at ${vx} m/s. In a scaled calculation the landing surface is ${height} m below the launch point. Ignoring air drag, take g = 10 m/s². What is the magnitude of its final velocity, rounded to three decimals?`, answer: speed, unit: "m/s",
      explanation: `Vertical fall gives ${height} = 5t² and t = ${time} s. Horizontal speed remains ${vx} m/s and downward speed becomes ${10 * time} m/s. Their perpendicular resultant is ${speed} m/s.`,
      distractors: [{ value: 10 * time, reason: "Only the downward speed is included." }, { value: vx, reason: "Only the constant horizontal component is included." }, { value: vx + 10 * time, reason: "Perpendicular velocity components are combined in quadrature, not directly added." }] };
  } },
  { id: "raoult-vapor-composition", chapterId: "chem_12_solutions_electrochemistry", topicId: "chem-5-vapour", level: 4, build(i) {
    const massB = 40 + 20 * i;
    const molesB = massB / 40;
    const answer = round(300 / (3 + molesB));
    return { stem: `An ideal binary solution contains 20 g of A (molar mass 20 g/mol) and ${massB} g of B (molar mass 40 g/mol). At the stated temperature, pure A and B have vapor pressures 90 kPa and 30 kPa. What percentage of the equilibrium vapor's molecules are A, to three decimals?`, answer, unit: "%",
      explanation: `The liquid has 1 mol A and ${molesB} mol B. Raoult's law makes the vapor partial-pressure ratio 90 to ${30 * molesB}. The A percentage of the vapor is 100 × 90/(90 + ${30 * molesB}) = ${answer}%.`,
      distractors: [{ value: round(100 / (1 + molesB)), reason: "This is the mole percentage in the liquid rather than in the vapor." }, { value: round(300 / (4 + molesB)), reason: "This uses the pure vapor pressure of B in the mixture instead of its partial pressure." }, { value: round(300 / molesB), reason: "This divides by the partial pressure of B instead of the total vapor pressure." }] };
  } },
  { id: "linear-organ-growth", chapterId: "bot_11_plant_physiology", topicId: "bio-4-growth", level: 2, build(i) {
    const cycles = 4 + i;
    return { stem: `In a model of arithmetic plant growth, one cell divides once per cycle and only one daughter retains the ability to divide. The other daughter stays alive and differentiates. Starting with one dividing cell, how many total cells are present after ${cycles} cycles?`, answer: cycles + 1, unit: "cells",
      explanation: `Each cycle adds one differentiated cell while retaining one dividing cell. After ${cycles} cycles there are ${cycles + 1} living cells.`,
      distractors: [{ value: cycles, reason: "This counts the differentiated cells but omits the retained dividing cell." }, { value: 2 ** cycles, reason: "This assumes both daughters keep dividing, which is exponential growth." }, { value: 2 * cycles, reason: "This counts the retained dividing cell again after each division." }] };
  } },
  { id: "differential-quadrat-density", chapterId: "bot_12_ecology", topicId: "bio-10-populations", level: 3, build(i) {
    const shade = 9 + i;
    const open = 5 + i;
    const predicted = shade * 20 + open * 10;
    return { stem: `Two representative 4 m² quadrats contain ${shade} seedlings in shade and ${open} seedlings in open ground, respectively. A plot contains 80 m² of shaded habitat and 40 m² of open habitat. Using the matching quadrat densities, estimate the total number of seedlings in the plot.`, answer: predicted, unit: "seedlings",
      explanation: `Apply the shaded density to 80 m², giving ${20 * shade} seedlings. Apply the open density to 40 m², giving ${10 * open}. Their sum is ${predicted}.`,
      distractors: [{ value: 10 * shade + 20 * open, reason: "This swaps the two habitat areas." }, { value: 30 * shade, reason: "This applies the shaded density to the entire plot." }, { value: 30 * open, reason: "This applies the open density to the entire plot." }] };
  } },
  { id: "dna-content-cell-cycle-count", chapterId: "bot_11_cell_cycle", topicId: "bio-3-division", level: 3, build(i) {
    const g1 = 12 + 2 * i;
    const g2 = 6 + i;
    const cells = g1 + g2;
    const dna = 2 * g1 + 4 * g2;
    return { stem: `A plant preparation contains ${cells} diploid cells, all in G1 or G2. Together they contain ${dna} units of nuclear DNA, with C defined as the DNA amount in one haploid nucleus. How many cells are in G2?`, answer: g2, unit: "cells",
      explanation: `G1 cells contain 2C and G2 cells contain 4C. All ${cells} cells would have ${2 * cells} units in G1. The extra ${dna - 2 * cells} units are 2 per G2 cell, giving ${g2} G2 cells.`,
      distractors: [{ value: g1, reason: "This is the number in G1, not G2." }, { value: dna / 2, reason: "This counts one cell for every 2C of DNA, even though G2 cells contain 4C each." }, { value: cells, reason: "If every cell were in G2, the measured DNA amount would be larger." }] };
  } },
  { id: "gas-exchange-respiratory-mixture", chapterId: "bot_11_plant_physiology", topicId: "bio-4-respiration", level: 4, build(i) {
    const lipidShare = [20, 25, 30, 40, 60, 70][i];
    const carbon = 200 - 0.6 * lipidShare;
    return { stem: `A model plant tissue oxidizes only carbohydrate and lipid, with respiratory quotients 1.0 and 0.7, respectively. It consumes 200 mL O₂ and gives ${carbon} mL CO₂ in a fixed interval. All gas volumes refer to the same conditions. What percentage of its oxygen consumption supports lipid oxidation?`, answer: lipidShare, unit: "%",
      explanation: `Let x mL be oxygen used for lipid. Total CO₂ is (200 − x) × 1 + x × 0.7 = 200 − 0.3x. With ${carbon} mL CO₂, x is ${2 * lipidShare} mL, or ${lipidShare}% of the oxygen.`,
      distractors: [{ value: 100 - lipidShare, reason: "This gives the fraction used for carbohydrate oxidation." }, { value: round(carbon / 2), reason: "This multiplies the overall respiratory quotient by 100 instead of solving the mixture." }, { value: lipidShare * 0.3, reason: "This interprets the CO₂ deficit as the lipid fraction without accounting for the difference in quotients." }] };
  } },
  { id: "ecosystem-net-population-density", chapterId: "bot_12_ecology", topicId: "bio-10-populations", level: 4, build(i) {
    const initial = 200 + 20 * i;
    const birth = initial / 5;
    const loss = initial / 10;
    const net = initial + birth - loss + 10 - 5;
    return { stem: `A plant population initially has ${initial} individuals in 10 m². During a season, recruitment adds 20% and mortality removes 10%, both based on the initial population. Ten plants are also transplanted in and five are removed. The area mapped at the final survey covers 15 m² and contains all surviving plants. What is the resulting density to three decimals?`, answer: round(net / 15), unit: "individuals/m²",
      explanation: `Recruitment adds ${birth}, mortality removes ${loss}, and net movement adds five. The final count is ${net}. Dividing by the final area of 15 m² gives ${round(net / 15)} individuals/m².`,
      distractors: [{ value: round(net / 10), reason: "This uses the initial instead of final area." }, { value: round((initial + birth - loss) / 15), reason: "This omits net immigration." }, { value: round((initial + birth + loss + 5) / 15), reason: "This incorrectly adds mortality to the population." }] };
  } },
];
