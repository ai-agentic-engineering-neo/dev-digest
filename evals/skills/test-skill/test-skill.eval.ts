import { describeSkill, runSkillCases } from "../../src/index.js";
import { cases } from "./test-skill.cases.js";

describeSkill("test-skill", () => runSkillCases("test-skill", cases));
