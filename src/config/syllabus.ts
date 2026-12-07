import type { SyllabusChapter, SubjectName } from "@/types/domain";
import { OFFICIAL_TOPICS } from "./syllabus-2026";

const LEGACY_CHAPTERS: SyllabusChapter[] = [
  // PHYSICS — Class 11
  {
    id: "phy_11_units_measurements",
    subject: "Physics",
    classLevel: 11,
    name: "Units and Measurements",
    weightagePercent: 4,
    topics: ["SI Units", "Dimensional Analysis", "Significant Figures", "Error Propagation"],
    keyFormulas: ["$\\frac{\\Delta Z}{Z} = a\\frac{\\Delta A}{A} + b\\frac{\\Delta B}{B}$", "$[G] = M^{-1}L^{3}T^{-2}$"],
  },
  {
    id: "phy_11_kinematics",
    subject: "Physics",
    classLevel: 11,
    name: "Motion in a Straight Line & Plane",
    weightagePercent: 7,
    topics: ["Graphs of Motion", "Relative Velocity", "Projectile Motion", "Uniform Circular Motion"],
    keyFormulas: ["$v^2 = u^2 + 2as$", "$R = \\frac{u^2 \\sin 2\\theta}{g}$", "$H = \\frac{u^2 \\sin^2\\theta}{2g}$"],
  },
  {
    id: "phy_11_laws_of_motion",
    subject: "Physics",
    classLevel: 11,
    name: "Laws of Motion",
    weightagePercent: 6,
    topics: ["Newton's Laws", "Pulley Constraints", "Friction", "Circular Banking"],
    keyFormulas: ["$F = ma$", "$f_s \\le \\mu_s N$", "$\\tan\\theta = \\frac{v^2}{rg}$"],
  },
  {
    id: "phy_11_work_energy_power",
    subject: "Physics",
    classLevel: 11,
    name: "Work, Energy and Power",
    weightagePercent: 5,
    topics: ["Work-Energy Theorem", "Conservation of Mechanical Energy", "Collisions", "Power"],
    keyFormulas: ["$W_{net} = \\Delta K$", "$P = \\vec{F} \\cdot \\vec{v}$"],
  },
  {
    id: "phy_11_rotational_motion",
    subject: "Physics",
    classLevel: 11,
    name: "System of Particles and Rotational Motion",
    weightagePercent: 7,
    topics: ["Centre of Mass", "Moment of Inertia", "Torque", "Angular Momentum", "Rolling Motion"],
    keyFormulas: ["$\\tau = I\\alpha$", "$L = I\\omega$", "$a_{roll} = \\frac{g\\sin\\theta}{1 + I/(mR^2)}$"],
  },
  {
    id: "phy_11_gravitation",
    subject: "Physics",
    classLevel: 11,
    name: "Gravitation",
    weightagePercent: 5,
    topics: ["Kepler's Laws", "Variation of g", "Orbital Velocity", "Escape Velocity"],
    keyFormulas: ["$v_e = \\sqrt{\\frac{2GM}{R}}$", "$T^2 \\propto r^3$"],
  },
  {
    id: "phy_11_thermodynamics",
    subject: "Physics",
    classLevel: 11,
    name: "Thermodynamics & Kinetic Theory",
    weightagePercent: 8,
    topics: ["First Law", "Isothermal & Adiabatic Processes", "Carnot Engine", "RMS Speed & Degrees of Freedom"],
    keyFormulas: ["$dQ = dU + dW$", "$PV^\\gamma = \\text{const}$", "$v_{rms} = \\sqrt{\\frac{3RT}{M}}$"],
  },
  {
    id: "phy_11_oscillations_waves",
    subject: "Physics",
    classLevel: 11,
    name: "Oscillations and Waves",
    weightagePercent: 6,
    topics: ["SHM Equations", "Simple Pendulum", "Standing Waves", "Organ Pipes & Beats"],
    keyFormulas: ["$a = -\\omega^2 x$", "$T = 2\\pi\\sqrt{\\frac{l}{g}}$", "$f_{beat} = |f_1 - f_2|$"],
  },
  // PHYSICS — Class 12
  {
    id: "phy_12_electrostatics",
    subject: "Physics",
    classLevel: 12,
    name: "Electrostatics & Capacitance",
    weightagePercent: 9,
    topics: ["Coulomb's Law", "Gauss's Law", "Electric Potential", "Capacitor Networks", "Dielectrics"],
    keyFormulas: ["$E = \\frac{kQ}{r^2}$", "$C = \\frac{\\varepsilon_0 A}{d}$", "$U = \\frac{1}{2}CV^2$"],
  },
  {
    id: "phy_12_current_electricity",
    subject: "Physics",
    classLevel: 12,
    name: "Current Electricity",
    weightagePercent: 9,
    topics: ["Drift Velocity", "Series & Parallel Resistors", "Kirchhoff's Laws", "Wheatstone Bridge & Potentiometer"],
    keyFormulas: ["$V = IR$", "$\\frac{1}{R_{eq}} = \\frac{1}{R_1} + \\frac{1}{R_2}$", "$I = neAv_d$"],
  },
  {
    id: "phy_12_magnetism_emi",
    subject: "Physics",
    classLevel: 12,
    name: "Moving Charges, Magnetism & EMI",
    weightagePercent: 10,
    topics: ["Biot-Savart Law", "Ampere's Law", "Lorentz Force", "Faraday's Law", "LCR AC Circuits"],
    keyFormulas: ["$F = qvB\\sin\\theta$", "$\\varepsilon = -\\frac{d\\Phi}{dt}$", "$Z = \\sqrt{R^2 + (X_L - X_C)^2}$"],
  },
  {
    id: "phy_12_optics",
    subject: "Physics",
    classLevel: 12,
    name: "Ray and Wave Optics",
    weightagePercent: 10,
    topics: ["Mirrors & Lenses", "Prism Refraction", "YDSE Interference", "Diffraction & Polarization"],
    keyFormulas: ["$\\frac{1}{f} = \\frac{1}{v} - \\frac{1}{u}$", "$\\beta = \\frac{\\lambda D}{d}$"],
  },
  {
    id: "phy_12_modern_physics",
    subject: "Physics",
    classLevel: 12,
    name: "Dual Nature, Atoms, Nuclei & Semiconductors",
    weightagePercent: 10,
    topics: ["Photoelectric Effect", "Bohr Model", "Radioactive Decay", "Logic Gates & p-n Junction"],
    keyFormulas: ["$K_{max} = h\\nu - \\phi_0$", "$E_n = -\\frac{13.6}{n^2}\\text{ eV}$"],
  },

  // CHEMISTRY — Class 11
  {
    id: "chem_11_mole_atomic",
    subject: "Chemistry",
    classLevel: 11,
    name: "Mole Concept & Atomic Structure",
    weightagePercent: 8,
    topics: ["Stoichiometry", "Limiting Reagent", "Quantum Numbers", "de Broglie & Heisenberg"],
    keyFormulas: ["$n = \\frac{m}{M}$", "$\\lambda = \\frac{h}{mv}$"],
  },
  {
    id: "chem_11_bonding_periodicity",
    subject: "Chemistry",
    classLevel: 11,
    name: "Periodicity & Chemical Bonding",
    weightagePercent: 10,
    topics: ["Periodic Trends", "VSEPR Theory", "Hybridization", "Molecular Orbital Theory"],
    keyFormulas: ["$\\text{Bond Order} = \\frac{N_b - N_a}{2}$"],
  },
  {
    id: "chem_11_thermodynamics_equilibrium",
    subject: "Chemistry",
    classLevel: 11,
    name: "Chemical Thermodynamics & Equilibrium",
    weightagePercent: 12,
    topics: ["Enthalpy & Hess's Law", "Gibbs Free Energy", "Le Chatelier's Principle", "pH & Buffer Solutions", "Solubility Product"],
    keyFormulas: ["$\\Delta G = \\Delta H - T\\Delta S$", "$pH = pK_a + \\log\\frac{[\\text{Salt}]}{[\\text{Acid}]}$"],
  },
  {
    id: "chem_11_goc_hydrocarbons",
    subject: "Chemistry",
    classLevel: 11,
    name: "General Organic Chemistry & Hydrocarbons",
    weightagePercent: 12,
    topics: ["Inductive & Resonance Effects", "Isomerism", "Alkanes, Alkenes & Alkynes", "Aromaticity & Electrophilic Substitution"],
    keyFormulas: ["Hückel Rule: $(4n+2)\\pi$ electrons"],
  },
  // CHEMISTRY — Class 12
  {
    id: "chem_12_solutions_electrochemistry",
    subject: "Chemistry",
    classLevel: 12,
    name: "Solutions, Electrochemistry & Chemical Kinetics",
    weightagePercent: 16,
    topics: ["Raoult's Law", "Colligative Properties", "Nernst Equation", "First Order Kinetics", "Arrhenius Equation"],
    keyFormulas: ["$E = E^\\circ - \\frac{0.0591}{n}\\log Q$", "$k = \\frac{2.303}{t}\\log\\frac{[A]_0}{[A]}$"],
  },
  {
    id: "chem_12_p_d_f_coordination",
    subject: "Chemistry",
    classLevel: 12,
    name: "p-Block, d & f-Block & Coordination Compounds",
    weightagePercent: 16,
    topics: ["Oxidation States", "Crystal Field Theory", "IUPAC Naming", "Magnetic Moment"],
    keyFormulas: ["$\\mu = \\sqrt{n(n+2)}\\text{ BM}$"],
  },
  {
    id: "chem_12_organic_functional",
    subject: "Chemistry",
    classLevel: 12,
    name: "Haloalkanes, Alcohols, Aldehydes, Amines & Biomolecules",
    weightagePercent: 26,
    topics: ["SN1 & SN2", "Aldol & Cannizzaro", "Carboxylic Acids", "Diazonium Salts", "Carbohydrates & Amino Acids"],
    keyFormulas: ["SN2 rate $\\propto [\\text{Substrate}][\\text{Nucleophile}]$"],
  },

  // BOTANY — Class 11 & 12
  {
    id: "bot_11_diversity_classification",
    subject: "Botany",
    classLevel: 11,
    name: "Biological Classification & Plant Kingdom",
    weightagePercent: 12,
    topics: ["Five Kingdom Classification", "Algae, Bryophytes, Pteridophytes", "Gymnosperms & Angiosperms"],
  },
  {
    id: "bot_11_morphology_anatomy",
    subject: "Botany",
    classLevel: 11,
    name: "Morphology & Anatomy of Flowering Plants",
    weightagePercent: 12,
    topics: ["Root, Stem, Leaf Modifications", "Floral Formulae", "Vascular Bundles", "Secondary Growth"],
  },
  {
    id: "bot_11_cell_cycle",
    subject: "Botany",
    classLevel: 11,
    name: "Cell: The Unit of Life & Cell Cycle",
    weightagePercent: 14,
    topics: ["Prokaryotic vs Eukaryotic Organelles", "Mitosis", "Meiosis I & II", "Crossing Over"],
  },
  {
    id: "bot_11_plant_physiology",
    subject: "Botany",
    classLevel: 11,
    name: "Photosynthesis, Respiration & Plant Growth",
    weightagePercent: 16,
    topics: ["Light Reaction & Calvin Cycle", "C3 vs C4 Pathway", "Glycolysis & Krebs Cycle", "Auxins, Gibberellins, ABA"],
  },
  {
    id: "bot_12_plant_reproduction",
    subject: "Botany",
    classLevel: 12,
    name: "Sexual Reproduction in Flowering Plants",
    weightagePercent: 12,
    topics: ["Microsporogenesis", "Embryo Sac", "Pollination", "Double Fertilization"],
  },
  {
    id: "bot_12_genetics_molecular",
    subject: "Botany",
    classLevel: 12,
    name: "Principles of Inheritance & Molecular Basis",
    weightagePercent: 20,
    topics: ["Mendelian Crosses", "Linkage", "DNA Replication", "Transcription & Lac Operon"],
  },
  {
    id: "bot_12_ecology",
    subject: "Botany",
    classLevel: 12,
    name: "Organisms, Populations, Ecosystem & Biodiversity",
    weightagePercent: 14,
    topics: ["Population Growth Curves", "Ecological Pyramids", "Energy Flow", "Biodiversity Conservation"],
  },

  // ZOOLOGY — Class 11 & 12
  {
    id: "zoo_11_animal_kingdom",
    subject: "Zoology",
    classLevel: 11,
    name: "Animal Kingdom & Structural Organisation",
    weightagePercent: 14,
    topics: ["Non-Chordate Phyla", "Chordata Classification", "Animal Tissues", "Frog Anatomy"],
  },
  {
    id: "zoo_11_biomolecules",
    subject: "Zoology",
    classLevel: 11,
    name: "Biomolecules",
    weightagePercent: 10,
    topics: ["Enzymes & Michaelis-Menten", "Proteins & Nucleic Acids", "Secondary Metabolites"],
  },
  {
    id: "zoo_11_human_physiology_1",
    subject: "Zoology",
    classLevel: 11,
    name: "Breathing, Body Fluids & Excretion",
    weightagePercent: 18,
    topics: ["Oxygen Dissociation Curve", "Cardiac Cycle & ECG", "Counter-Current Mechanism", "GFR Regulation"],
  },
  {
    id: "zoo_11_human_physiology_2",
    subject: "Zoology",
    classLevel: 11,
    name: "Locomotion, Neural Control & Endocrine System",
    weightagePercent: 18,
    topics: ["Sliding Filament Theory", "Action Potential & Synapse", "Pituitary & Thyroid Hormones"],
  },
  {
    id: "zoo_12_human_reproduction",
    subject: "Zoology",
    classLevel: 12,
    name: "Human Reproduction & Reproductive Health",
    weightagePercent: 14,
    topics: ["Spermatogenesis & Oogenesis", "Menstrual Cycle", "Placenta", "ART & Contraception"],
  },
  {
    id: "zoo_12_evolution_health",
    subject: "Zoology",
    classLevel: 12,
    name: "Evolution, Human Health & Disease",
    weightagePercent: 14,
    topics: ["Hardy-Weinberg Equilibrium", "Adaptive Radiation", "Innate & Acquired Immunity", "AIDS & Cancer"],
  },
  {
    id: "zoo_12_biotechnology",
    subject: "Zoology",
    classLevel: 12,
    name: "Biotechnology Principles & Applications",
    weightagePercent: 12,
    topics: ["Restriction Enzymes & pBR322", "PCR & Gel Electrophoresis", "Bt Cotton & Gene Therapy"],
  },
];

const NEW_CHAPTERS: SyllabusChapter[] = [
  { id: "phy_11_solids_fluids_thermal", subject: "Physics", classLevel: 11, name: "Mechanical and Thermal Properties of Matter", weightagePercent: 0, topics: [] },
  { id: "phy_11_experimental_skills", subject: "Physics", classLevel: 11, name: "Experimental Skills · Mechanics, Fluids and Heat", weightagePercent: 0, topics: [] },
  { id: "phy_12_em_waves", subject: "Physics", classLevel: 12, name: "Electromagnetic Waves", weightagePercent: 0, topics: [] },
  { id: "phy_12_experimental_skills", subject: "Physics", classLevel: 12, name: "Experimental Skills · Electricity, Optics and Devices", weightagePercent: 0, topics: [] },
  { id: "chem_11_redox", subject: "Chemistry", classLevel: 11, name: "Redox Reactions", weightagePercent: 0, topics: [] },
  { id: "chem_11_purification", subject: "Chemistry", classLevel: 11, name: "Purification and Characterization of Organic Compounds", weightagePercent: 0, topics: [] },
  { id: "chem_12_practical", subject: "Chemistry", classLevel: 12, name: "Principles of Practical Chemistry", weightagePercent: 0, topics: [] },
  { id: "zoo_12_microbes_welfare", subject: "Zoology", classLevel: 12, name: "Microbes in Human Welfare", weightagePercent: 0, topics: [] },
];

export const NEET_SYLLABUS = [...LEGACY_CHAPTERS, ...NEW_CHAPTERS].map((chapter) => {
  const officialTopics = OFFICIAL_TOPICS.filter((topic) => topic.chapterId === chapter.id);
  return {
    ...chapter,
    topics: officialTopics.map((topic) => topic.name),
    officialUnitIds: [...new Set(officialTopics.map((topic) => topic.unitId))],
    officialTopics,
  };
});

export const SUBJECT_LIST: SubjectName[] = ["Physics", "Chemistry", "Botany", "Zoology"];

export function getChaptersBySubject(subject: SubjectName): SyllabusChapter[] {
  return NEET_SYLLABUS.filter((c) => c.subject === subject);
}

export function getChapterById(chapterId: string): SyllabusChapter | undefined {
  return NEET_SYLLABUS.find((c) => c.id === chapterId);
}
