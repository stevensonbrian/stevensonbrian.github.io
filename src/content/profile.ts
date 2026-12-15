/**
 * Single source of truth for the portfolio.
 *
 * RULE: only facts Brian has supplied go here. Anything not yet known stays
 * empty and is marked `pending`, and the renderer shows a quiet "details to
 * come" line instead of filler. Nothing is inferred: e.g. skills are not tied
 * to a project unless Brian says they were used there.
 *
 * When the résumé arrives, fill in `when`, `where`, `summary` and `points`,
 * set `resume.url` (drop the PDF in /public), and set DRAFT = false.
 */

/** While true, editor-only notes (things to confirm before publishing) are shown. */
export const DRAFT = false;

export interface Entry {
  title: string;
  org?: string;
  when?: string;
  where?: string;
  summary?: string;
  points?: string[];
  tags?: string[];
  links?: { label: string; href: string }[];
  /** Waiting on details from the résumé. */
  pending?: boolean;
  /** Editor note, shown only while DRAFT. */
  note?: string;
}

export interface Profile {
  name: string;
  headline: string;
  about: string[];
  interests: string[];
  experience: Entry[];
  research: Entry[];
  projects: Entry[];
  skills: { group: string; items: string[] }[];
  education: Entry[];
  resume: { url: string | null; updated?: string };
  contact: { label: string; value: string; href: string }[];
  /** Editor notes for whole sections. */
  sectionNotes: Partial<Record<SectionId, string>>;
}

export type SectionId = 'about' | 'experience' | 'research' | 'projects' | 'skills' | 'education' | 'resume' | 'contact';

export const SECTIONS: { id: SectionId; label: string }[] = [
  { id: 'about', label: 'About' },
  { id: 'experience', label: 'Experience' },
  { id: 'research', label: 'Research' },
  { id: 'projects', label: 'Projects' },
  { id: 'skills', label: 'Skills' },
  { id: 'education', label: 'Education' },
  { id: 'resume', label: 'Resume' },
  { id: 'contact', label: 'Contact' },
];

export const profile: Profile = {
  name: 'Brian Stevenson',
  headline: 'Electrical & Computer Engineering · Rice University',
  about: [
    'I study Electrical and Computer Engineering at Rice University, with a specialization in AI and Systems and a minor in Data Science.',
    'My research has spanned PCB power-regulation review for a neural recording platform, terahertz ellipsometry for nondestructive materials characterization, multimodal machine learning for video anomaly detection, and 2D semiconductor fabrication.',
    'In summer 2027 I join Iridium as an incoming Software Engineering Intern.',
  ],
  interests: [
    'Embedded systems', 'Electrical engineering', 'Computer engineering', 'Aerospace', 'Satellite communications',
    'Digital design', 'Hardware and software integration', 'Machine learning', 'Technical program management',
  ],
  experience: [
    { title: 'Software Engineering Intern (incoming)', org: 'Iridium', when: 'Summer 2027' },
    {
      title: 'Logistics Processor', org: 'Nordstrom', where: 'Scottsdale, AZ', when: 'May 2026 – Aug 2026',
      points: [
        'Picked, packed, and shipped online customer orders, consistently meeting daily productivity metrics, including units per hour (UPH), packages per hour (PPH), and on-time performance targets for in-store pickup and web orders.',
        'Received and unloaded freight shipments, verified shipment accuracy, and processed incoming inventory to maintain organized stockroom operations.',
      ],
    },
    {
      title: 'Stock and Sales Associate', org: 'BYLT Premium Basics', where: 'Scottsdale, AZ', when: 'May 2025 – Aug 2025',
      points: [
        'Managed and organized stockroom inventory to streamline daily retail operations.',
        'Received, sorted, and processed high-volume product shipments.',
        'Led the training of a new associate on stockroom organization, inventory management, and shipment procedures.',
        'Assisted customers with product inquiries, styling recommendations, and merchandise retrieval to support sales and customer satisfaction.',
      ],
    },
    {
      title: 'In-Store Shopper', org: 'Whole Foods Market', where: 'Phoenix, AZ', when: 'Jan 2025 – Jul 2025',
      points: [
        'Accurately and efficiently fulfilled online grocery orders, averaging approximately 90 units per hour (UPH).',
        'Coordinated curbside and in-store order pickups to ensure timely customer service.',
        'Assisted customers with product inquiries and merchandise location.',
        'Replenished shelves and rotated inventory based on expiration dates to maintain product freshness.',
      ],
    },
    {
      title: 'Stockroom Operations Associate', org: 'Kohl’s', where: 'Scottsdale, AZ', when: 'Oct 2024 – Jan 2025',
      points: [
        'Processed incoming shipments, organized stockroom inventory, and fulfilled online orders at approximately 40 units per hour (UPH).',
        'Managed high-volume Amazon returns in a fast-paced retail environment.',
        'Assisted customers with product inquiries and general customer service needs.',
        'Replenished merchandise and updated seasonal signage to maintain an organized sales floor.',
      ],
    },
  ],
  research: [
    {
      title: 'Undergraduate Researcher', org: 'Rice Integrated Systems and Electromagnetics (RISE) Lab', where: 'Houston, TX', when: 'Sep 2026 – Present',
      points: [
        'Review a low-dropout (LDO) power regulation PCB in KiCad for a mixed-signal neural recording platform being redesigned to support 1,000 channels, up from 500.',
        'Evaluate component selection, voltage regulation, and power delivery to support pre-fabrication design verification.',
      ],
      tags: ['KiCad', 'Power regulation', 'Design verification'],
    },
    {
      title: 'Undergraduate Researcher', org: 'Everitt Lab, U.S. Army DEVCOM Army Research Laboratory–South', where: 'Houston, TX', when: 'Jan 2026 – May 2026',
      points: [
        'Operated a frequency-domain terahertz (THz) ellipsometer for nondestructive materials characterization, performing Brewster-angle scans, Ψ/Δ, Mueller matrix, and transmission measurements in collaboration with Duke University researchers.',
        'Authored a technical SOP manual covering instrument startup/shutdown, optical alignment, WVASE data acquisition, troubleshooting, and four measurement procedures to standardize experimental workflows and support researcher onboarding.',
        'Processed ellipsometry data using existing Python scripts and generated Matplotlib visualizations to support interpretation of material optical properties.',
      ],
      tags: ['THz ellipsometry', 'WVASE', 'Python', 'Matplotlib'],
    },
    {
      title: 'Undergraduate Machine Learning Researcher', org: 'Data Mine of the Rockies Program, U.S. Space Force Space Systems Command', where: 'Remote', when: 'Jan 2026 – May 2026',
      points: [
        'Implemented the YOLOv8 object detection module and contributed to the design of a multilayer perceptron (MLP) data fusion engine integrating outputs from YOLOv8, CLIP, and a Temporal CNN.',
        'Helped develop a three-layer multimodal anomaly detection system that achieved 90.0% anomaly recall and 82.6% overall accuracy, trained and evaluated on 1,900 videos across 13 anomaly categories from the UCF Crime Dataset.',
        'Supported video preprocessing in Python/PyTorch, extracting frames and segmenting footage into model-ready clips.',
        'Collaborated with USSF Space Systems Command on an eight-person, cross-university team using Agile sprints and shared JupyterLab workflows on Purdue’s ANVIL supercomputer.',
      ],
      tags: ['YOLOv8', 'PyTorch', 'CLIP', 'JupyterLab'],
    },
    {
      title: 'Optical Science Research Intern', org: 'The University of Arizona KEYS Research Internship', where: 'Tucson, AZ', when: 'May 2024 – Jul 2024',
      points: [
        'Fabricated an h-BN-encapsulated WSe₂/MoSe₂ moiré heterobilayer using mechanical exfoliation and nanofabrication.',
        'Characterized two-dimensional semiconductors using data analysis, optical microscopy, and photoluminescence spectroscopy.',
        'Presented research poster as first author at the annual KEYS Showcase and AZBio Awards.',
      ],
    },
  ],
  projects: [
    {
      title: 'PWM LED Dimmer PCB', when: 'Fall 2026',
      points: [
        'Designed and routed the PCB layout for a 555 timer-based PWM LED dimmer in KiCad with adjustable duty-cycle control and power-entry protection, then hand-soldered the components.',
        'Completed KiCad electrical and design rule checks (ERC/DRC) with zero violations, verifying PCB schematic and layout.',
      ],
      tags: ['KiCad', 'PCB layout', 'Schematic capture'],
    },
    {
      title: 'Embedded Game Controller', when: 'Spring 2026',
      points: [
        'Designed and breadboarded a game controller using a TI MSPM0 MCU, integrating an analog joystick, push buttons, and LEDs.',
        'Programmed the MCU in C to read analog joystick position (ADC) and digital button states (GPIO), transmitting live input over structured UART messages to a Python-based keymapper for real-time gameplay control.',
        'Used MCU interrupt functionality to wake the controller on button input and disable LEDs after 10 seconds of inactivity.',
        'Built software-PWM lighting effects (brightness, blinking, RGB transitions) using duty-cycled delays to visualize joystick position.',
      ],
      tags: ['C', 'Code Composer Studio', 'TI MSPM0'],
    },
    {
      title: 'Interactive 3D Portfolio', when: '2026',
      summary: 'This site: a real-time 3D Boeing 787-9 premium-economy cabin modelled in metres and rendered through a custom low-resolution pixel-art pipeline.',
      tags: ['TypeScript', 'Three.js', 'GLSL', 'WebGL2'],
    },
  ],
  skills: [
    { group: 'Hardware', items: ['KiCad', 'LTspice', 'PCB Layout', 'Schematic Capture', 'Soldering', 'Circuit Prototyping', 'Hardware Testing & Troubleshooting'] },
    { group: 'Programming & Tools', items: ['Python (Pandas, NumPy, Matplotlib, PyTorch)', 'C', 'Git', 'GitHub', 'SolidWorks', 'Excel', 'LaTeX'] },
    { group: 'Embedded Systems', items: ['TI MSPM0 Microcontrollers', 'Code Composer Studio', 'GPIO', 'ADC', 'PWM', 'UART'] },
    { group: 'Test & Instrumentation', items: ['Oscilloscopes', 'Multimeters', 'Analog Discovery 3', 'THz Ellipsometry', 'Nondestructive Materials Characterization', 'Data Acquisition', 'Technical Documentation', 'Standard Operating Procedures (SOPs)'] },
    { group: 'Currently Developing', items: ['Digital Logic Design', 'MATLAB'] },
    { group: 'Languages', items: ['English (Native)', 'Spanish (Professional Proficiency)'] },
  ],
  education: [
    {
      title: 'B.S. Electrical and Computer Engineering', org: 'Rice University', where: 'Houston, TX', when: 'Aug 2025 – May 2029',
      points: [
        'Minor in Data Science · Specialization: AI and Systems',
        'GPA: 3.47',
        'Relevant coursework: Fundamentals of Electrical Engineering I; Physical Electronics I; Fundamentals of Computer Engineering; Computational Thinking (Python)',
        'Spring 2027: Signals, Systems, and Transforms; Physical Electronics II; Analog Circuits',
      ],
    },
  ],
  // Set to 'Brian_Stevenson_Resume.pdf' once the phone-free PDF is in /public.
  resume: { url: null },
  contact: [
    { label: 'Email', value: 'bs163@rice.edu', href: 'mailto:bs163@rice.edu' },
    { label: 'LinkedIn', value: 'linkedin.com/in/stevensonbrianj', href: 'https://www.linkedin.com/in/stevensonbrianj' },
    { label: 'GitHub', value: 'github.com/stevensonbrian', href: 'https://github.com/stevensonbrian' },
  ],
  sectionNotes: {},
};
