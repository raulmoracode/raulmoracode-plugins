import ui from "@opencode/ui";
import {
  addSkill,
  emptyState,
  isRecord,
  parseActivation,
  seedFromMessages,
  visibleSkills,
} from "../src/logic.ts";

export function createSkills({ Server, subscribe, isDisposed, notify, ignore }) {
  const skillStates = new Map();

  function updateSkillSession(sessionId, reduce) {
    const before = skillStates.get(sessionId) ?? emptyState();
    const next = reduce(before);
    if (next !== before) {
      skillStates.set(sessionId, next);
      notify();
    }
  }

  subscribe(Server.OnEvent("session.skill.activated", { allServers: true }), (event) => {
    if (isDisposed()) {
      return;
    }
    const activation = parseActivation(event.data);
    if (!activation) {
      return;
    }
    updateSkillSession(activation.sessionID, (state) => addSkill(state, activation.skill));
  });

  subscribe(Server.OnEvent("session.execution.started", { allServers: true }), (event) => {
    if (isDisposed()) {
      return;
    }
    const data = event.data;
    if (!isRecord(data) || typeof data.sessionID !== "string") {
      return;
    }
    if (skillStates.delete(data.sessionID)) {
      notify();
    }
  });

  function renderSection(sessionId, rawMessages) {
    const rawSkills = [...rawMessages].reverse();
    const currentSkills = skillStates.get(sessionId) ?? emptyState();
    const seeded = seedFromMessages(currentSkills, rawSkills);
    if (seeded !== currentSkills) {
      skillStates.set(sessionId, seeded);
    }
    const activeSkills = visibleSkills(seeded, ignore, true);

    return ui.col({ w: "full", gap: 6 }, [
      ui.text("Skills", { size: 13, weight: "semibold" }),
      ...(activeSkills.length > 0
        ? activeSkills.map((skill) => ui.text(skill.name, { size: 12, color: "text-weak" }))
        : [ui.text("No skills active in this turn.", { size: 12, color: "text-weak" })]),
    ]);
  }

  return { renderSection };
}
