// The catalog contains original editorial scripts. Study findings are scoped to their cohorts.
const evidence = (doi, url, year, population, conditions, measurements, limitation, finding) =>
  ({ doi, url, year, population, conditions, measurements, limitation, finding });

const study = [
  evidence("10.1519/JSC.0000000000001272", "https://pubmed.ncbi.nlm.nih.gov/26605807/", 2016,
    "21 young resistance-trained men", "Random assignment to 1 or 3 minutes of rest; eight weeks",
    "Squat and bench press 1RM and ultrasound muscle thickness",
    "Small sample of trained young men", "Three minutes led to greater gains in tested maximal strength."),
  evidence("10.1519/JSC.0b013e31823a3b15", "https://pubmed.ncbi.nlm.nih.gov/22027847/", 2012,
    "Young untrained men in the two training groups", "Full versus partial elbow flexion, twice weekly for ten weeks",
    "Elbow flexion 1RM and ultrasound muscle thickness",
    "One exercise and an untrained sample", "The full-range group gained more maximal elbow-flexion strength."),
  evidence("10.1249/MSS.0000000000001764", "https://pmc.ncbi.nlm.nih.gov/articles/PMC6303131/", 2019,
    "34 resistance-trained men who completed the study", "One, three or five sets per exercise for eight weeks",
    "Squat and bench 1RM, bench endurance and ultrasound muscle thickness",
    "Short study with trained men and specific exercises", "Higher volumes favored growth at some measured sites.")
];

const palette = (bg, ink, accent, muted, font) => ({ bg, ink, accent, muted, font });

export const brands = {
  FitWithJim: {
    // Black and white (brands/fitwithjim.json). The forest/cream/lime prototype palette was rejected on 2026-12-07.
    style: palette("#000000", "#ffffff", "#bdbdbd", "#5a5a5a", "Sans-Bold"),
    audience: "Recreational lifters using the primary product", voice: "Clear and encouraging",
    format: "chart", identity: "Black and white with the official italic J; product UI unaltered", characters: "Joint diagram",
    prohibited: "Body shaming and numeric promises", research: "Review cue accuracy before publication",
    objective: "Exercise-library engagement"
  },
  DailyGym: {
    style: palette("#122135", "#f3f5f7", "#ffd45f", "#48556c", "Sans-Bold"),
    audience: "Beginners learning gym movements", voice: "Brief and direct",
    format: "chart", identity: "Navy, gold and field-guide graphics", characters: "Joint diagram",
    prohibited: "Intimidation and hustle slogans", research: "Review cue accuracy before publication",
    objective: "Saves"
  },
  FormLab: {
    style: palette("#10292a", "#e0f8ee", "#60e6c2", "#315556", "Sans-Bold"),
    audience: "Evidence-curious lifters", voice: "Precise and qualified",
    format: "experiment", identity: "Mint and dark teal on a laboratory grid", characters: "No presenter",
    prohibited: "Quantitative graphics without source data", research: "Primary study and claim review",
    objective: "Study engagement"
  },
  GymMindset: {
    style: palette("#231622", "#fce9d5", "#ff9d77", "#604452", "Serif-Bold"),
    audience: "Lifters building a consistent habit", voice: "Quiet and observant",
    format: "parable", identity: "Plum shadows, copper objects and serif titles", characters: "Gym objects as protagonists",
    prohibited: "Transformation promises and motivational yelling", research: "Original fictional scripts",
    objective: "Completion and replays"
  },
  "Walk It Off": {
    style: palette("#eee5d4", "#242c49", "#914529", "#b4a692", "Serif-Bold"),
    audience: "Desk workers taking a movement break", voice: "Gentle and concise",
    format: "mobility", identity: "Warm paper with indigo and rust movement marks", characters: "Joint diagram",
    prohibited: "Treatment claims and forced end ranges", research: "Professional review of movement and cues",
    objective: "Saves and routine completion"
  },
  "Gym Ranked": {
    style: palette("#241d38", "#fcf1ff", "#f6a0df", "#615176", "Sans-Bold"),
    audience: "Gear and programming enthusiasts", voice: "Opinionated with clear criteria",
    format: "experiment", identity: "Dark violet, pink and side-by-side comparisons", characters: "No presenter",
    prohibited: "Undisclosed sponsorship and universal rankings", research: "Disclose comparison basis and limitations",
    objective: "Discussion and shares"
  }
};

const job = (id, brand, visual, subtitle, sound, beats, source, labels) => ({
  id, brand, format: brands[brand].format, style: brands[brand].style, subtitle, sound,
  scenes: beats.map(([heading, caption]) => ({ heading, caption, visual, ...(labels && { labels }) })),
  ...(source && { evidence: source })
});

export const jobs = [
  job("rest-clock", "FormLab", "study", "", 1, [
    ["One more minute?", "What happened when lifters trained with different rest clocks?"],
    ["Same program.", "21 trained men. Eight weeks. Two rest intervals."],
    ["Three won here.", study[0].finding]
  ], study[0], ["1 MIN REST", "3 MIN REST"]),
  job("curl-range", "FormLab", "study", "", 2, [
    ["How far to curl?", "Researchers compared full and partial elbow flexion."],
    ["Two arcs.", "Young untrained men lifted twice a week for ten weeks."],
    ["Strength test.", study[1].finding]
  ], study[1], ["FULL RANGE", "PARTIAL RANGE"]),
  job("set-count", "Gym Ranked", "study", "", 3, [
    ["Do sets add up?", "Researchers compared one, three and five sets."],
    ["The endpoints.", "Trained men followed their assigned plans for eight weeks."],
    ["Growth varied.", study[2].finding]
  ], study[2], ["1 SET", "5 SETS"]),
  job("last-plate", "GymMindset", "plate", "ORIGINAL GYM FICTION", 4, [
    ["The last plate", "Everyone reached for the big plates."],
    ["In the corner", "The smallest one never left the rack."],
    ["Next Tuesday", "It was exactly the weight she needed."]
  ]),
  job("empty-bench", "GymMindset", "bench", "ORIGINAL GYM FICTION", 5, [
    ["An empty bench", "At closing time, it felt like the room had forgotten her."],
    ["A place kept", "The cleaner straightened the bench beside her bag."],
    ["Six tomorrow", "She booked the same spot for the morning."]
  ]),
  job("pencil-mark", "GymMindset", "log", "ORIGINAL GYM FICTION", 6, [
    ["The pencil mark", "He left the page empty when a session went badly."],
    ["One small line", "Today he wrote down the lift he finished."],
    ["The next page", "For once, he knew where to start."]
  ]),
  job("elbow-arc", "FitWithJim", "curl", "MOVEMENT SCHEMATIC", 7, [
    ["The elbow arc", "An unloaded diagram of elbow flexion."],
    ["Pivot here", "Watch the marked elbow as the hand rises."],
    ["Trace it back", "Follow the same arc on the return."]
  ]),
  job("shoulder-arc", "DailyGym", "raise", "MOVEMENT SCHEMATIC", 8, [
    ["A side raise", "Follow the arm through this shoulder movement."],
    ["The shoulder", "The highlighted line shows the moving arm."],
    ["Down slowly", "Trace the arm back to the starting position."]
  ]),
  job("heel-rise", "FitWithJim", "heel", "MOVEMENT SCHEMATIC", 9, [
    ["The heel rise", "Watch the heel lift from the floor line."],
    ["Up from the foot", "Notice the body's small upward shift."],
    ["Return to floor", "Watch the heel come back down."]
  ]),
  job("desk-march", "Walk It Off", "march", "DESK BREAK  /  ILLUSTRATED CUE", 10, [
    ["A small march", "Stand beside a steady support."],
    ["Lift and lower", "Try a small knee lift, then set the foot down."],
    ["Switch sides", "Repeat at an easy pace on the other side."]
  ]),
  job("side-reach", "Walk It Off", "reach", "DESK BREAK  /  ILLUSTRATED CUE", 11, [
    ["An easy reach", "Let one arm rest by your side."],
    ["Reach up", "Sweep the arm up within a comfortable range."],
    ["Back to start", "Bring it down slowly and swap arms."]
  ]),
  job("neck-tilt", "Walk It Off", "tilt", "DESK BREAK  /  ILLUSTRATED CUE", 12, [
    ["A gentle tilt", "Start with the shoulders relaxed."],
    ["A small range", "Gently tip one ear toward the shoulder."],
    ["Return to center", "Come back slowly, then try the other side."]
  ])
];
