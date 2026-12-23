import { similarity } from "../lib/spike/dedupe";
// S5 calibration on synthetic pairs (real-posting calibration still needs user samples).
const samePosting = [
  [{ company: "Acme", title: "Backend Engineer", text: "node typescript postgres redis api rest" },
   { company: "Acme", title: "Backend Engineer", text: "node typescript postgres redis api rest" }],
  [{ company: "Acme", title: "Backend Engineer", text: "node typescript postgres redis api rest payments" },
   { company: "Acme Inc.", title: "Backend Engineer (Node)", text: "node typescript postgres redis api billing" }],
  [{ company: "Glints", title: "Software Engineer", text: "react typescript frontend ui" },
   { company: "Glints", title: "Software Engineer", text: "react typescript frontend design system" }],
] as const;
const different = [
  [{ company: "Acme", title: "Backend Engineer", text: "node typescript postgres redis" },
   { company: "Acme", title: "Product Manager", text: "roadmap stakeholders jira discovery" }],
  [{ company: "Acme", title: "Backend Engineer", text: "node typescript postgres redis api" },
   { company: "Beta", title: "Backend Engineer", text: "node typescript postgres redis api" }],
  [{ company: "Acme", title: "Designer", text: "figma ui ux research" },
   { company: "Beta", title: "Data Analyst", text: "sql python dashboards pandas" }],
] as const;
for (const [label, pairs] of [["SAME", samePosting], ["DIFF", different]] as const)
  for (const [a, b] of pairs) console.log(label, similarity(a, b).toFixed(2));
console.log("Note: pair 2 in SAME scores low if company/title strings differ — normalized equality is brittle; consider token-overlap for company/title too before MVP.");
