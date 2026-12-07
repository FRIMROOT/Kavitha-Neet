import type { SyllabusUnitSeed } from "./types";

export const CHEMISTRY_UNITS: SyllabusUnitSeed[] = [
  { number: 1, name: "Basic Concepts in Chemistry", chapters: { chem_11_mole_atomic: {
    matter: ["Matter and chemical combination", "Atoms, elements, molecules and compounds", "Dalton's model", "Laws of combination", "Atomic and molecular masses"],
    quantities: ["Chemical quantities", "Mole and molar mass", "Mass percentages", "Empirical and molecular formulas", "Reaction equations and stoichiometry"],
  } } },
  { number: 2, name: "Atomic Structure", chapters: { chem_11_mole_atomic: {
    models: ["Atomic models and evidence", "Radiation and photoelectric effect", "Hydrogen spectrum", "Bohr postulates, orbital radii and energies, and limitations"],
    quantum: ["Quantum model", "de Broglie wavelength", "Heisenberg uncertainty", "Orbitals and radial variation of ψ and ψ² for 1s and 2s", "Quantum numbers and electron spin", "Shapes of s, p and d orbitals"],
    configuration: ["Electron configuration", "Aufbau, Pauli and Hund rules", "Stability of half-filled and filled subshells"],
  } } },
  { number: 3, name: "Chemical Bonding and Molecular Structure", chapters: { chem_11_bonding_periodicity: {
    ionic: ["Ionic and covalent bonding", "Kossel–Lewis model", "Ionic bond formation and lattice enthalpy", "Electronegativity, Fajans' rule and dipole moments"],
    shapes: ["Molecular structure", "VSEPR shapes", "Valence-bond theory", "s, p and d hybridization", "Resonance"],
    orbitals: ["Molecular orbitals", "Linear combination of atomic orbitals", "Bonding and antibonding orbitals", "Sigma and pi bonds", "Homonuclear diatomic configurations", "Bond order, energy and length"],
    other: ["Metallic and hydrogen bonding", "Basic metallic bonding", "Hydrogen bonding and its applications"],
  } } },
  { number: 4, name: "Chemical Thermodynamics", chapters: { chem_11_thermodynamics_equilibrium: {
    fundamentals: ["Thermodynamic foundations", "System and surroundings", "Intensive and extensive properties", "State functions and process types", "First law, heat, work, internal energy and enthalpy", "Heat and molar heat capacity"],
    enthalpy: ["Thermochemical cycles", "Hess's law", "Bond dissociation, combustion, formation and atomization enthalpies", "Sublimation, phase change, hydration, ionization and solution enthalpies"],
    spontaneity: ["Spontaneity", "Second law and entropy of the universe", "Gibbs energy criteria", "Standard Gibbs energy and equilibrium constant"],
  } } },
  { number: 5, name: "Solutions", chapters: { chem_12_solutions_electrochemistry: {
    concentrations: ["Solution composition", "Molarity, molality and mole fraction", "Mass and volume percentage"],
    vapour: ["Vapour pressure", "Raoult's law", "Ideal and nonideal behaviour", "Pressure–composition plots"],
    colligative: ["Colligative effects", "Relative vapour-pressure lowering", "Freezing depression and boiling elevation", "Osmotic pressure", "Molar mass and van't Hoff factor"],
  } } },
  { number: 6, name: "Equilibrium", chapters: { chem_11_thermodynamics_equilibrium: {
    physical: ["Physical equilibrium", "Dynamic equilibrium", "Solid–liquid, liquid–gas and solid–gas equilibria", "Henry's law"],
    chemical: ["Chemical equilibrium", "Kc and Kp", "Gibbs energy and equilibrium", "Concentration, pressure, temperature and catalyst effects", "Le Châtelier's principle"],
    ionic: ["Ionic equilibrium", "Strong and weak electrolytes", "Arrhenius, Brønsted–Lowry and Lewis definitions", "Multistage ionization and acid/base constants", "Water ionization and pH", "Common-ion effect, salt hydrolysis, buffers and solubility product"],
  } } },
  { number: 7, name: "Redox Reactions and Electrochemistry", chapters: {
    chem_11_redox: {
      redox: ["Oxidation and reduction", "Electron transfer", "Oxidation-state rules", "Balancing redox equations"],
    },
    chem_12_solutions_electrochemistry: {
      conduction: ["Electrolyte conduction", "Metallic and electrolytic conduction", "Conductance and molar conductivity", "Concentration dependence and Kohlrausch's law"],
      cells: ["Electrochemical cells", "Electrolytic and galvanic cells", "Electrodes and standard potentials", "Half-reactions and cell EMF measurement", "Nernst equation and Gibbs energy", "Dry cells, lead accumulators and fuel cells"],
    },
  } },
  { number: 8, name: "Chemical Kinetics", chapters: { chem_12_solutions_electrochemistry: {
    rates: ["Rates and rate laws", "Concentration, pressure, temperature and catalyst effects", "Elementary and complex reactions", "Order and molecularity", "Rate constant and units"],
    models: ["Kinetic models", "Zero- and first-order differential and integrated forms", "Half-life", "Arrhenius relation and activation energy", "Bimolecular gas-collision theory without derivation"],
  } } },
  { number: 9, name: "Periodic Classification and Properties", chapters: { chem_11_bonding_periodicity: {
    periodicity: ["Periodicity", "Modern periodic law and table", "s, p, d and f blocks", "Atomic and ionic size", "Ionization and electron-gain enthalpies", "Valence, oxidation state and reactivity trends"],
  } } },
  { number: 10, name: "p-Block Elements", chapters: { chem_12_p_d_f_coordination: {
    main_group: ["Groups 13–18", "Electronic configurations", "Physical and chemical trends across periods and down groups", "First-member anomalies"],
  } } },
  { number: 11, name: "d- and f-Block Elements", chapters: { chem_12_p_d_f_coordination: {
    transition: ["First-row transition metals", "Occurrence and configurations", "Physical properties, ionization enthalpy and radii", "Oxidation states, colour, catalysis and magnetism", "Complexes, interstitial compounds and alloys", "Dichromate and permanganate preparation, properties and uses"],
    inner_transition: ["Inner transition metals", "Lanthanoid configurations, oxidation states and contraction", "Actinoid configurations and oxidation states"],
  } } },
  { number: 12, name: "Coordination Compounds", chapters: { chem_12_p_d_f_coordination: {
    complexes: ["Coordination structure", "Werner model", "Ligands, coordination number, denticity and chelation", "Mononuclear naming and isomerism"],
    bonding: ["Coordination bonding", "Valence-bond and basic crystal-field ideas", "Colour and magnetism", "Applications in analysis, metallurgy and biology"],
  } } },
  { number: 13, name: "Purification and Characterization of Organic Compounds", chapters: { chem_11_purification: {
    separation: ["Purification methods", "Crystallization and sublimation", "Distillation and differential extraction", "Chromatography principles and uses"],
    analysis: ["Elemental analysis", "Qualitative N, S, P and halogen detection", "Basic quantitative estimation of C, H, N, halogens, S and P", "Empirical and molecular formula calculations"],
  } } },
  { number: 14, name: "Basic Principles of Organic Chemistry", chapters: { chem_11_goc_hydrocarbons: {
    structure: ["Organic structure and naming", "Carbon tetravalency and s/p hybridization", "Functional groups including halogen, O, N and S compounds", "Homologous series", "Structural and stereoisomerism", "Common and IUPAC names"],
    reactivity: ["Organic reaction fundamentals", "Homolysis and heterolysis", "Radicals, carbocations and carbanions", "Electrophiles and nucleophiles", "Inductive, electromeric, resonance and hyperconjugative effects", "Substitution, addition, elimination and rearrangement"],
  } } },
  { number: 15, name: "Hydrocarbons", chapters: { chem_11_goc_hydrocarbons: {
    alkane: ["Alkanes", "Classification, nomenclature and preparation", "Properties and reactions", "Ethane Newman and sawhorse views", "Radical halogenation"],
    unsaturated: ["Alkenes and alkynes", "Preparation, naming and isomerism", "Alkene geometrical isomerism", "Electrophilic addition, regioselectivity and peroxide effect", "Hydrogenation, halogenation and hydration", "Ozonolysis and polymerization", "Acidity of alkynes"],
    aromatic: ["Aromatic hydrocarbons", "Benzene structure and aromaticity", "Naming and substitution mechanisms", "Halogenation and nitration", "Friedel–Crafts alkylation and acylation", "Directing influence"],
  } } },
  { number: 16, name: "Organic Compounds Containing Halogens", chapters: { chem_12_organic_functional: {
    halogens: ["Organohalogen chemistry", "Preparation, properties and reactions", "Carbon–halogen bond", "Substitution mechanisms", "Uses and environmental effects of chloroform, iodoform, freons and DDT"],
  } } },
  { number: 17, name: "Organic Compounds Containing Oxygen", chapters: { chem_12_organic_functional: {
    alcohols: ["Alcohols, phenols and ethers", "Preparation, properties and uses", "Alcohol classification and identification", "Alcohol dehydration", "Phenol acidity, substitution and Reimer–Tiemann", "Ether structure"],
    carbonyls: ["Aldehydes and ketones", "Carbonyl bonding and relative reactivity", "Addition of HCN, ammonia derivatives and Grignard reagents", "Oxidation and Wolff–Kishner and Clemmensen reduction", "Alpha-hydrogen acidity", "Aldol, Cannizzaro and haloform reactions", "Distinguishing carbonyl tests"],
    acids: ["Carboxylic acids", "Preparation, properties and uses", "Acid strength and substituent effects"],
  } } },
  { number: 18, name: "Organic Compounds Containing Nitrogen", chapters: { chem_12_organic_functional: {
    nitrogen: ["Amines and diazonium salts", "Amine structure, naming and classification", "Preparation and reactions", "Basicity and distinguishing primary, secondary and tertiary amines", "Synthetic uses of diazonium salts"],
  } } },
  { number: 19, name: "Biomolecules", chapters: { chem_12_organic_functional: {
    carbohydrates: ["Carbohydrates", "Aldoses and ketoses", "Glucose and fructose", "Monomers of sucrose, lactose and maltose"],
    proteins: ["Proteins and enzymes", "Alpha-amino acids and peptide linkage", "Levels of protein structure", "Denaturation and enzymes"],
    other: ["Vitamins, nucleic acids and hormones", "Vitamin classes and functions", "DNA and RNA constituents and roles", "Basic hormone overview"],
  } } },
  { number: 20, name: "Principles of Practical Chemistry", chapters: { chem_12_practical: {
    detection: ["Qualitative organic tests", "Nitrogen, sulphur and halogens", "Alcohol and phenol OH groups", "Aldehyde and ketone carbonyls", "Carboxyl and amino groups"],
    preparations: ["Preparative chemistry", "Mohr's salt and potash alum", "Acetanilide, p-nitroacetanilide, aniline yellow and iodoform"],
    quantitative: ["Titration and salt analysis", "Acid–base indicators", "Permanganate versus oxalate and Mohr's salt", "Lead, copper, aluminium, ferric, zinc, nickel, calcium, barium, magnesium and ammonium cations", "Carbonate, sulfide, sulfate, nitrate, nitrite, chloride, bromide and iodide anions of soluble salts"],
    experiments: ["Physical chemistry experiments", "Copper sulfate solution enthalpy", "Strong acid–base neutralization enthalpy", "Lyophilic and lyophobic sols", "Iodide–hydrogen peroxide kinetics at room temperature"],
  } } },
];
