import ui from "@opencode/ui";
import type { SkillRef, SkillsState } from "../src/logic.ts";
import {
  addSkill,
  emptyState,
  isRecord,
  parseActivation,
  parseSessionStatus,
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

const SESSION_EVENTS = [
  "session.status",
  "session.idle",
  "session.execution.started",
  "session.execution.succeeded",
  "session.execution.failed",
  "session.execution.interrupted",
] as const;

interface SessionRecord {
  readonly active: boolean;
  readonly skills: SkillsState;
  readonly blockedVersion: number | null;
  readonly lastRenderedVersion: number | null;
  readonly blockNextRender: boolean;
}

export function createSkills({ Server, subscribe, isDisposed, notify, ignore }: SkillsDeps) {
  const records = new Map<string, SessionRecord>();

  function activate(sessionId: string, executionStarted: boolean) {
    const existing = records.get(sessionId);
    if (!existing) {
      records.set(sessionId, {
        active: true,
        skills: emptyState(),
        blockedVersion: null,
        lastRenderedVersion: null,
        blockNextRender: executionStarted,
      });
      notify();
      return;
    }
    if (existing.active && !executionStarted) {
      return;
    }
    const blockedVersion = existing.lastRenderedVersion;
    const blockNextRender = executionStarted && blockedVersion === null;
    const changed =
      !existing.active ||
      existing.skills.skills.length > 0 ||
      existing.skills.turnID !== undefined ||
      existing.blockedVersion !== blockedVersion ||
      existing.blockNextRender !== blockNextRender;
    records.set(sessionId, {
      active: true,
      skills: emptyState(),
      blockedVersion,
      lastRenderedVersion: existing.lastRenderedVersion,
      blockNextRender,
    });
    if (changed) {
      notify();
    }
  }

  function deactivate(sessionId: string) {
    const existing = records.get(sessionId);
    if (!existing) {
      return;
    }
    const changed =
      existing.active ||
      existing.skills.skills.length > 0 ||
      existing.skills.turnID !== undefined ||
      existing.blockedVersion !== null;
    if (!changed) {
      return;
    }
    records.set(sessionId, {
      ...existing,
      active: false,
      skills: emptyState(),
      blockedVersion: null,
      blockNextRender: false,
    });
    notify();
  }

  for (const eventName of SESSION_EVENTS) {
    subscribe(Server.OnEvent(eventName, { allServers: true }), (event: unknown) => {
      if (isDisposed()) {
        return;
      }
      const data = isRecord(event) ? event.data : undefined;
      const status = parseSessionStatus(eventName, data);
      if (!status) {
        return;
      }
      if (status.activity === "active") {
        activate(status.sessionID, status.executionStarted);
      } else {
        deactivate(status.sessionID);
      }
    });
  }

  subscribe(Server.OnEvent("session.skill.activated", { allServers: true }), (event: unknown) => {
    if (isDisposed()) {
      return;
    }
    const data = isRecord(event) ? event.data : undefined;
    const activation = parseActivation(data);
    if (!activation) {
      return;
    }
    const existing = records.get(activation.sessionID);
    if (!existing?.active) {
      return;
    }
    const next = addSkill(existing.skills, activation.skill);
    if (next !== existing.skills) {
      records.set(activation.sessionID, { ...existing, skills: next });
      notify();
    }
  });

  function renderSection(
    sessionId: string,
    rawMessages: readonly unknown[],
    messagesVersion: number,
  ) {
    const existing = records.get(sessionId);
    let record = existing;
    let activeSkills: readonly SkillRef[] = [];

    if (record) {
      if (record.lastRenderedVersion !== messagesVersion) {
        record = { ...record, lastRenderedVersion: messagesVersion };
      }
      if (record.active) {
        if (record.blockNextRender) {
          record = { ...record, blockNextRender: false, blockedVersion: messagesVersion };
          activeSkills = visibleSkills(record.skills, ignore);
        } else if (record.blockedVersion === messagesVersion) {
          activeSkills = visibleSkills(record.skills, ignore);
        } else {
          if (record.blockedVersion !== null) {
            record = { ...record, blockedVersion: null };
          }
          const rawSkills = [...rawMessages].reverse();
          const seeded = seedFromMessages(record.skills, rawSkills);
          if (seeded !== record.skills) {
            record = { ...record, skills: seeded };
          }
          activeSkills = visibleSkills(seeded, ignore);
        }
      }
      if (record !== existing) {
        records.set(sessionId, record);
      }
    }

    return ui.col({ w: "full", gap: 6 }, [
      ui.text("Skills", { size: 13, weight: "semibold" }),
      ...(activeSkills.length > 0
        ? activeSkills.map((skill) => ui.text(skill.name, { size: 12, color: "text-weak" }))
        : [
            ui.text(record?.active ? "No skills active in this turn." : "No skills in use.", {
              size: 12,
              color: "text-weak",
            }),
          ]),
    ]);
  }

  function sweep(): boolean {
    if (isDisposed()) {
      return false;
    }
    let removed = false;
    for (const [sessionId, record] of [...records.entries()]) {
      if (!record.active) {
        records.delete(sessionId);
        removed = true;
      }
    }
    return removed;
  }

  return { renderSection, sweep };
}
