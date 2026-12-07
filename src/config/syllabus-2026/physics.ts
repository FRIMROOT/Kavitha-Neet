import type { SyllabusUnitSeed } from "./types";

export const PHYSICS_UNITS: SyllabusUnitSeed[] = [
  { number: 1, name: "Physics and Measurement", chapters: { phy_11_units_measurements: {
    units: ["Measurement systems", "SI base and derived quantities", "Least count", "Significant figures", "Measurement errors"],
    dimensions: ["Dimensional analysis", "Dimensions of physical quantities", "Applications and limitations of dimensional equations"],
  } } },
  { number: 2, name: "Kinematics", chapters: { phy_11_kinematics: {
    linear: ["Motion in one dimension", "Reference frames", "Average and instantaneous speed and velocity", "Position–time and velocity–time graphs", "Uniform and nonuniform motion", "Constant-acceleration equations"],
    vectors: ["Vectors", "Scalar and vector quantities", "Unit vectors and resolution", "Vector addition and subtraction", "Dot and cross products", "Relative velocity"],
    planar: ["Motion in a plane", "Projectile motion", "Uniform circular motion"],
  } } },
  { number: 3, name: "Laws of Motion", chapters: { phy_11_laws_of_motion: {
    newton: ["Newtonian dynamics", "Force and inertia", "Newton's three laws", "Momentum and impulse", "Conservation of linear momentum", "Equilibrium of concurrent forces"],
    friction: ["Friction", "Static and kinetic friction", "Laws of friction", "Rolling friction"],
    circular: ["Circular dynamics", "Centripetal force", "Level and banked roads"],
  } } },
  { number: 4, name: "Work, Energy and Power", chapters: { phy_11_work_energy_power: {
    work: ["Work and power", "Work by constant and variable forces", "Kinetic and potential energy", "Work–energy theorem", "Power"],
    conservation: ["Mechanical energy", "Elastic potential energy", "Conservative and nonconservative forces", "Conservation of mechanical energy", "Vertical circular motion"],
    collisions: ["Collisions", "Elastic and inelastic collisions in one and two dimensions"],
  } } },
  { number: 5, name: "Rotational Motion", chapters: { phy_11_rotational_motion: {
    mass: ["Centre of mass", "Two-particle systems", "Rigid bodies"],
    rotation: ["Rotational dynamics", "Moment of a force and torque", "Angular momentum and its conservation", "Rigid-body equilibrium", "Rotational equations of motion", "Linear and angular analogies"],
    inertia: ["Rotational inertia", "Radius of gyration", "Moments of inertia of simple shapes", "Parallel- and perpendicular-axis theorems"],
  } } },
  { number: 6, name: "Gravitation", chapters: { phy_11_gravitation: {
    field: ["Gravitational field and potential", "Newton's gravitation law", "Variation of gravity with altitude and depth", "Potential and potential energy"],
    orbits: ["Orbits", "Kepler's laws", "Escape speed", "Orbital speed, period and satellite energy"],
  } } },
  { number: 7, name: "Properties of Solids and Liquids", chapters: { phy_11_solids_fluids_thermal: {
    elasticity: ["Elastic solids", "Stress and strain", "Hooke's law", "Young, bulk and shear moduli"],
    fluid_statics: ["Fluid statics", "Hydrostatic pressure", "Gravity and pressure", "Pascal's law and applications"],
    flow: ["Fluid flow", "Viscosity and Stokes' law", "Terminal speed", "Critical velocity", "Streamline and turbulent flow", "Bernoulli's principle and applications"],
    interfaces: ["Liquid surfaces", "Surface tension and surface energy", "Contact angle", "Pressure in drops and bubbles", "Capillary rise"],
    heat: ["Thermal properties", "Heat and temperature", "Expansion", "Specific heat and calorimetry", "Phase changes and latent heat", "Conduction, convection and radiation"],
  } } },
  { number: 8, name: "Thermodynamics", chapters: { phy_11_thermodynamics: {
    laws: ["Laws of thermodynamics", "Zeroth law and thermal equilibrium", "Heat, work and internal energy", "First law", "Second law"],
    processes: ["Thermodynamic processes", "Isothermal and adiabatic paths", "Reversible and irreversible processes"],
  } } },
  { number: 9, name: "Kinetic Theory of Gases", chapters: { phy_11_thermodynamics: {
    model: ["Ideal gases", "Ideal-gas equation", "Compression work", "Kinetic theory assumptions", "Molecular origin of pressure and temperature"],
    motion: ["Molecular motion", "RMS speed", "Degrees of freedom", "Equipartition and gas heat capacities", "Mean free path", "Avogadro constant"],
  } } },
  { number: 10, name: "Oscillations and Waves", chapters: { phy_11_oscillations_waves: {
    oscillations: ["Periodic motion and SHM", "Period and frequency", "Displacement and phase", "Periodic functions", "Spring force", "Energy in SHM", "Simple-pendulum period derivation"],
    travelling: ["Progressive waves", "Longitudinal and transverse waves", "Wave speed and displacement equation", "Superposition and reflection"],
    standing: ["Standing waves", "Strings and organ pipes", "Fundamental and harmonics", "Beats"],
  } } },
  { number: 11, name: "Electrostatics", chapters: { phy_12_electrostatics: {
    field: ["Electric fields", "Charge conservation", "Coulomb's law", "Superposition and continuous charge", "Field lines", "Dipole field and torque", "Electric flux and Gauss's law", "Field of a long wire, plane sheet and thin spherical shell"],
    potential: ["Electric potential", "Potential of points, dipoles and charge systems", "Potential difference and equipotentials", "Potential energy of charges and dipoles"],
    capacitors: ["Capacitance", "Conductors and insulators", "Dielectric polarization", "Series and parallel capacitors", "Parallel plates with and without dielectric", "Stored energy"],
  } } },
  { number: 12, name: "Current Electricity", chapters: { phy_12_current_electricity: {
    conduction: ["Current and resistance", "Drift velocity and mobility", "Ohm's law", "Ohmic and nonohmic V–I graphs", "Resistivity and conductivity", "Resistance and temperature", "Electrical energy and power"],
    circuits: ["DC circuits", "Series and parallel resistors", "Cell EMF, terminal voltage and internal resistance", "Cell combinations", "Kirchhoff's laws", "Wheatstone and metre bridges"],
  } } },
  { number: 13, name: "Magnetic Effects of Current and Magnetism", chapters: { phy_12_magnetism_emi: {
    currents: ["Magnetic effects of currents", "Biot–Savart law and circular loops", "Ampère's law for a straight wire and solenoid", "Force on moving charge and current", "Parallel conductors and ampere definition"],
    dipoles: ["Magnetic dipoles", "Current-loop moment and torque", "Moving-coil galvanometer and sensitivity", "Conversion to ammeter or voltmeter", "Bar magnet field on axis and equator", "Dipole torque and field lines"],
    materials: ["Magnetic materials", "Diamagnetic, paramagnetic and ferromagnetic behaviour", "Examples and temperature effects"],
  } } },
  { number: 14, name: "Electromagnetic Induction and Alternating Currents", chapters: { phy_12_magnetism_emi: {
    induction: ["Induction", "Faraday's and Lenz's laws", "Induced EMF and current", "Eddy currents", "Self and mutual inductance", "AC generators and transformers"],
    ac: ["Alternating current", "Peak and RMS quantities", "Reactance and impedance", "Series LCR resonance", "AC power and wattless current"],
  } } },
  { number: 15, name: "Electromagnetic Waves", chapters: { phy_12_em_waves: {
    waves: ["Electromagnetic radiation", "Displacement current", "Transverse waves and their properties", "Radio through gamma spectrum", "Applications of spectrum regions"],
  } } },
  { number: 16, name: "Optics", chapters: { phy_12_optics: {
    rays: ["Ray optics", "Reflection and spherical mirrors", "Mirror formula", "Plane and spherical refraction", "Thin lens and lensmaker formulas", "Total internal reflection", "Magnification and lens power", "Lenses in contact", "Prism refraction"],
    instruments: ["Optical instruments", "Microscopes", "Reflecting and refracting astronomical telescopes", "Magnifying power"],
    waves: ["Wave optics", "Wavefronts and Huygens' principle", "Reflection and refraction by wavefronts", "Coherence, double-slit interference and fringe width", "Single-slit diffraction and central width", "Polarization, Brewster's law and Polaroids"],
  } } },
  { number: 17, name: "Dual Nature of Matter and Radiation", chapters: { phy_12_modern_physics: {
    duality: ["Wave–particle duality", "Hertz and Lenard observations", "Photoelectric effect and Einstein equation", "Matter waves and de Broglie relation"],
  } } },
  { number: 18, name: "Atoms and Nuclei", chapters: { phy_12_modern_physics: {
    atoms: ["Atomic models", "Alpha scattering and Rutherford model", "Bohr levels and hydrogen spectrum"],
    nuclei: ["Nuclear structure and energy", "Nuclear size and constituents", "Atomic mass and mass–energy relation", "Mass defect and binding-energy curve", "Fission and fusion"],
  } } },
  { number: 19, name: "Electronic Devices", chapters: { phy_12_modern_physics: {
    semiconductors: ["Semiconductor devices", "Forward and reverse diode characteristics", "Rectification", "LED, photodiode and solar cell", "Zener characteristics and regulation"],
    logic: ["Digital logic", "OR, AND, NOT, NAND and NOR gates"],
  } } },
  { number: 20, name: "Experimental Skills", chapters: {
    phy_11_experimental_skills: {
      mechanics: ["Mechanics experiments", "Vernier diameters and depth", "Screw-gauge sheet and wire readings", "Pendulum amplitude squared versus time", "Mass by principle of moments", "Wire Young modulus"],
      matter: ["Fluids, sound and heat experiments", "Capillary rise and detergent effects", "Viscosity from terminal speed", "Resonance-tube sound speed", "Specific heat of solids and liquids by mixing"],
    },
    phy_12_experimental_skills: {
      circuits: ["Electrical measurements", "Wire resistivity by metre bridge", "Wire resistance using Ohm's law", "Galvanometer resistance and figure of merit by half deflection"],
      optics: ["Optics experiments", "Parallax focal length of convex and concave mirrors and convex lens", "Prism deviation versus incidence plot", "Glass-slab refractive index by travelling microscope"],
      devices: ["Electronics experiments", "Forward and reverse p–n curves", "Zener curve and breakdown voltage", "Identifying diodes, LEDs, resistors and capacitors"],
    },
  } },
];
