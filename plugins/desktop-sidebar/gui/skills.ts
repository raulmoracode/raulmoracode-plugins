import ui from "@opencode/ui";
import type { SkillsState } from "../src/logic.ts";
import {
  addSkill,
  emptyState,
  isRecord,
  parseActivation,
  seedFromMessages,
  visibleSkills,
} from "../src/logic.ts";

type Subscribe = <Event>(
  signal: GuiEventSignal<Event>,
  handler: (event: Event) => void,
) => GuiSignalConnection;

interface SkillsDeps {
  readonly Server: GuiServices["Server"];
  readonly subscribe: Subscribe;
  readonly isDisposed: () => boolean;
  readonly notify: () => void;
  readonly ignore: readonly string[];
}

export function createSkills({ Server, subscribe, isDisposed, notify, ignore }: SkillsDeps) {
  const skillStates = new Map<string, SkillsState>();

  function updateSkillSession(sessionId: string, reduce: (state: SkillsState) => SkillsState) {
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

  function renderSection(sessionId: string, rawMessages: readonly unknown[]) {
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
