import { describeSkill, runSkillCases } from "../../src/index.js";
import { cases } from "./unit-testing.cases.js";

describeSkill("unit-testing", () => runSkillCases("unit-testing", cases));
