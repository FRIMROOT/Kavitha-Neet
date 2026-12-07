import type { SyllabusUnitSeed } from "./types";

export const BIOLOGY_UNITS: SyllabusUnitSeed[] = [
  { number: 1, name: "Diversity in Living World", chapters: {
    bot_11_diversity_classification: {
      taxonomy: ["Diversity and taxonomy", "Characteristics of life", "Biodiversity and classification", "Taxonomy and systematics", "Species, ranks and binomial names"],
      kingdoms: ["Biological classification", "Five kingdoms", "Major Monera, Protista and Fungi groups", "Lichens, viruses and viroids"],
      plants: ["Plant diversity", "Key features and examples of algae, bryophytes, pteridophytes and gymnosperms"],
    },
    zoo_11_animal_kingdom: {
      animals: ["Animal diversity", "Nonchordate phyla", "Chordate classes", "Distinguishing traits and examples"],
    },
  } },
  { number: 2, name: "Structural Organisation in Animals and Plants", chapters: {
    bot_11_morphology_anatomy: {
      plant_structure: ["Flowering plant structure", "Root, stem and leaf forms and modifications", "Plant tissues and internal anatomy", "Racemose and cymose inflorescences", "Flowers, fruits and seeds", "Practical identification"],
      families: ["Plant families", "Malvaceae", "Brassicaceae (Cruciferae)", "Fabaceae (Leguminosae)", "Asteraceae (Compositae)", "Poaceae (Gramineae)"],
    },
    zoo_11_animal_kingdom: {
      tissues: ["Animal tissues and frog", "Animal tissues", "Brief frog morphology and anatomy", "Digestive, circulatory, respiratory, nervous and reproductive systems"],
    },
  } },
  { number: 3, name: "Cell Structure and Function", chapters: {
    bot_11_cell_cycle: {
      cells: ["Cell organization", "Cell theory", "Prokaryotic and eukaryotic cells", "Plant and animal cells", "Cell envelope, membrane and wall"],
      organelles: ["Cell components", "Endoplasmic reticulum, Golgi, lysosomes and vacuoles", "Mitochondria, ribosomes, plastids and microbodies", "Cytoskeleton, cilia, flagella and centrioles", "Nuclear membrane, chromatin and nucleolus"],
      division: ["Cell division", "Cell cycle", "Mitosis and meiosis with their significance"],
    },
    zoo_11_biomolecules: {
      molecules: ["Biomolecules", "Composition and roles of proteins, carbohydrates, lipids and nucleic acids"],
      enzymes: ["Enzymes", "Types, properties, activity, classification and names"],
    },
  } },
  { number: 4, name: "Plant Physiology", chapters: { bot_11_plant_physiology: {
    photosynthesis: ["Photosynthesis", "Autotrophy, chloroplasts and pigments", "Light and carbon-fixation phases", "Cyclic and noncyclic photophosphorylation", "Chemiosmosis", "C3 and C4 pathways and photorespiration", "Factors controlling photosynthesis"],
    respiration: ["Plant respiration", "Gas exchange", "Glycolysis and fermentation", "TCA cycle and electron transport", "ATP yields", "Amphibolic pathways and respiratory quotient"],
    growth: ["Plant growth and development", "Germination, growth phases, conditions and rates", "Differentiation, dedifferentiation and redifferentiation", "Cell development", "Auxin, gibberellin, cytokinin, ethylene and ABA"],
  } } },
  { number: 5, name: "Human Physiology", chapters: {
    zoo_11_human_physiology_1: {
      breathing: ["Breathing and respiration", "Animal respiratory organs at recall level", "Human respiratory system and breathing mechanics", "Gas exchange and transport", "Respiratory control and volumes", "Brief overview of asthma, emphysema and occupational disorders"],
      circulation: ["Circulation", "Blood, blood groups and clotting", "Lymph composition and roles", "Heart and vessels", "Cardiac cycle and output, ECG and double circulation", "Heart regulation", "Brief overview of hypertension, coronary disease, angina and failure"],
      excretion: ["Excretion and osmoregulation", "Ammonotelic, ureotelic and uricotelic strategies", "Kidney and urine formation", "Renin–angiotensin, atrial natriuretic factor and ADH", "Diabetes insipidus and other excretory organs", "Uraemia, stones, nephritis and renal failure", "Dialysis and artificial kidney"],
    },
    zoo_11_human_physiology_2: {
      movement: ["Locomotion and movement", "Ciliary, flagellar and muscular movement", "Contractile proteins and skeletal-muscle contraction", "Skeleton, practical identification and joints", "Brief overview of myasthenia, tetany, dystrophy, arthritis, osteoporosis and gout"],
      neural: ["Neural control", "Neurons and nerves", "Central, peripheral and visceral systems", "Generation and propagation of nerve impulses"],
      endocrine: ["Endocrine control", "Hypothalamus, pituitary, pineal, thyroid, parathyroid, adrenal, pancreas and gonads", "Basic mechanism of hormone action", "Hormonal regulation and hypo/hyperfunction", "Brief overview of growth disorders, goitres, diabetes and Addison's disease"],
    },
  } },
  { number: 6, name: "Reproduction", chapters: {
    bot_12_plant_reproduction: {
      flowering: ["Reproduction in flowering plants", "Flower structure and both gametophytes", "Pollination agents and types", "Outbreeding and pollen–pistil interactions", "Double fertilization", "Endosperm, embryos, seeds and fruits", "Apomixis, parthenocarpy and polyembryony"],
    },
    zoo_12_human_reproduction: {
      reproduction: ["Human reproduction", "Male and female systems, testis and ovary histology", "Gametogenesis and menstrual cycle", "Fertilization through blastocyst and implantation", "Elementary pregnancy, placenta, birth and lactation"],
      health: ["Reproductive health", "STI prevention", "Contraception and birth control", "Medical termination and amniocentesis", "Infertility and introductory IVF, ZIFT and GIFT"],
    },
  } },
  { number: 7, name: "Genetics and Evolution", chapters: {
    bot_12_genetics_molecular: {
      inheritance: ["Heredity and variation", "Mendelian inheritance and chromosome theory", "Incomplete dominance, codominance, multiple alleles and blood groups", "Pleiotropy and elementary polygenic inheritance", "Sex determination in humans, birds and bees", "Linkage, crossing over and sex-linked disorders", "Thalassemia and Down, Turner and Klinefelter syndromes"],
      molecular: ["Molecular inheritance", "Evidence for genetic material", "DNA and RNA structure and DNA packaging", "Replication and central dogma", "Transcription, genetic code, translation and protein synthesis", "Lac operon", "Human Genome Project and DNA fingerprinting"],
    },
    zoo_12_evolution_health: {
      evolution: ["Evolution", "Origin of life", "Fossil, anatomical, embryological and molecular evidence", "Darwin and modern synthesis", "Mutation, recombination and types of selection", "Gene flow, drift and Hardy–Weinberg equilibrium", "Adaptive radiation and human evolution"],
    },
  } },
  { number: 8, name: "Biology and Human Welfare", chapters: {
    zoo_12_evolution_health: {
      infections: ["Health and disease", "Human pathogens and parasites", "Malaria, filariasis, ascariasis and amoebiasis", "Typhoid, pneumonia, cold and ringworm", "Dengue and chikungunya", "Basic immunity, vaccination, HIV/AIDS and cancer"],
      wellbeing: ["Adolescent health", "Drug, alcohol and tobacco misuse"],
    },
    zoo_12_microbes_welfare: {
      microbes: ["Useful microbes", "Food processing and industrial products", "Wastewater treatment and energy production", "Biocontrol and biofertilizers"],
    },
  } },
  { number: 9, name: "Biotechnology and Its Applications", chapters: { zoo_12_biotechnology: {
    principles: ["Introductory biotechnology principles", "Recombinant DNA and genetic engineering concepts"],
    applications: ["Biotechnology in health and farming", "Human insulin, vaccines and gene therapy at a conceptual level", "Bt crops and transgenic animals", "Biosafety, biopiracy and patents"],
  } } },
  { number: 10, name: "Ecology and Environment", chapters: { bot_12_ecology: {
    populations: ["Population ecology", "Mutualism, competition, predation and parasitism", "Population growth, births, deaths and age structure"],
    ecosystems: ["Ecosystems", "Components and patterns", "Productivity and decomposition", "Energy flow", "Pyramids of number, biomass and energy"],
    conservation: ["Biodiversity and conservation", "Diversity patterns, importance and decline", "Hotspots and threatened species", "Extinction and Red Data Book", "Protected areas, biosphere reserves and sacred groves"],
  } } },
];
