import plugin from "@opencode/plugin";
import ui from "@opencode/ui";
import {
  addSkill,
  emptyState,
  hiddenSkills,
  isRecord,
  parseActivation,
  parseIgnore,
  seedFromMessages,
  visibleSkills,
} from "../src/logic.ts";

export default plugin.defineWindow((ctx) => {
  const Sessions = ctx.GetService("Sessions");
  const Server = ctx.GetService("Server");
  const options = isRecord(ctx.options) ? ctx.options : {};
  const ignore = hiddenSkills(parseIgnore(options.ignore), options.showOrchestrator === true);
  const changed = ctx.CreateSignal();
  const states = new Map();

  function updateSession(sessionId, reduce) {
    const before = states.get(sessionId) ?? emptyState();
    const next = reduce(before);
    if (next !== before) {
      states.set(sessionId, next);
      changed.Fire();
    }
  }

  Server.OnEvent("session.skill.activated", { allServers: true }).Connect((event) => {
    const activation = parseActivation(event.data);
    if (!activation) {
      return;
    }
    updateSession(activation.sessionID, (state) => addSkill(state, activation.skill));
  });

  Server.OnEvent("session.execution.started", { allServers: true }).Connect((event) => {
    const data = event.data;
    if (!isRecord(data) || typeof data.sessionID !== "string") {
      return;
    }
    if (states.delete(data.sessionID)) {
      changed.Fire();
    }
  });

  Server.OnEvent("session.execution.succeeded", { allServers: true }).Connect(() => {
    changed.Fire();
  });

  ctx.AddPanel({
    id: "main",
    title: "Skills",
    description: "Skills activated in the current turn",
    order: 60,
    render: (view, props) => {
      const session = Sessions.Get(props.sessionId);
      if (!session) {
        return null;
      }

      const path = `/api/session/${Server.EncodeUri(props.sessionId)}/message?limit=200&order=desc`;
      const resource = Server.Resource(path, session.messagesVersion, {
        server: session.serverId,
      });

      return view.Memo(
        "skills-panel",
        `${props.sessionId}:${session.busy ? 1 : 0}:${session.messagesVersion}:${changed.Version()}`,
        () => {
          const raw = Array.isArray(resource.json?.data) ? [...resource.json.data].reverse() : [];
          const state = states.get(props.sessionId) ?? emptyState();
          const seeded = seedFromMessages(state, raw);
          const visible = visibleSkills(seeded, ignore, session.busy === true);

          return ui.col({ w: "full", gap: 8, pad: 16 }, [
            ui.text("Skills", { size: 15, weight: "semibold" }),
            ...(visible.length > 0
              ? visible.map((skill) => ui.text(`→ ${skill.name}`, { size: 13, color: "text-weak" }))
              : [
                  ui.text("No skills active in this turn.", {
                    size: 13,
                    color: "text-weak",
                  }),
                ]),
          ]);
        },
      );
    },
  });
});
