require("dotenv").config({ path: ".env.local" });
require("dotenv").config({ path: ".env" });

const { createServer } = require("http");
const parse = require("url").parse;
const next = require("next");
const { Server } = require("socket.io");
const { parseCookie } = require("cookie");
const net = require("net");

const dev = process.env.NODE_ENV !== "production";
const hostname = process.env.HOSTNAME || "localhost";
const initialPort = parseInt(process.env.PORT || "3000", 10);

const PLUGIN_SYSTEM_ID_REGEX = /^[a-z0-9][a-z0-9_-]{1,63}$/;
const PLUGIN_EVENT_NAME_REGEX = /^[a-z0-9][a-z0-9._:-]{0,63}$/i;
const MAX_PLUGIN_PAYLOAD_BYTES = 64 * 1024;

function findAvailablePort(startPort) {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once("error", (err) => {
      if (err.code === "EADDRINUSE") {
        resolve(findAvailablePort(startPort + 1));
      } else {
        reject(err);
      }
    });
    server.once("listening", () => {
      server.close(() => {
        resolve(startPort);
      });
    });
    server.listen(startPort);
  });
}

findAvailablePort(initialPort)
  .then((port) => {
    const app = next({ dev, hostname, port });
    const handle = app.getRequestHandler();

    // Mapa em memória de presença por campanha
    // campaignId -> Map<userId, { userId, userName, actorId, role, online: boolean, socketId, updatedAt }>
    const campaignPresence = new Map();
    const campaignCombatRevisions = new Map();

    // Jukebox de Áudio — Estado em memória por campanha (Issue #60)
    // campaignId -> { tracks: Map<trackId, AudioTrack>, playingTrackIds: Set<string>, loopTrackIds: Set<string>, playingAts: Map<trackId, number> }
    const campaignAudioStates = new Map();

    // Assets da Campanha — Estado em memória de asset ativo por campanha (Issue #61)
    // campaignId -> CampaignAsset | null
    const campaignActiveAssets = new Map();

    // Mundo Ativo da Campanha — Estado em memória do mundo selecionado pelo Mestre
    // campaignId -> { id, name, coverUrl }
    const campaignActiveWorlds = new Map();

    function isMasterOnlineInCampaign(campaignId) {
      const roomPresence = campaignPresence.get(campaignId);
      if (!roomPresence) return false;
      for (const entry of roomPresence.values()) {
        if (entry.role === "master" && entry.online === true) {
          return true;
        }
      }
      return false;
    }

    function getOrCreateAudioState(campaignId) {
      if (!campaignAudioStates.has(campaignId)) {
        campaignAudioStates.set(campaignId, {
          tracks: new Map(),
          playingTrackIds: new Set(),
          loopTrackIds: new Set(),
          playingAts: new Map(),
        });
      }
      return campaignAudioStates.get(campaignId);
    }

    app.prepare().then(() => {
      const httpServer = createServer((req, res) => {
        const parsedUrl = parse(req.url, true);
        handle(req, res, parsedUrl);
      });

      const io = new Server(httpServer, {
        path: "/api/socket/io",
        // Use the exact configured path for both polling and WebSocket upgrades.
        // This avoids relying on a redirect for WebSocket requests.
        addTrailingSlash: false,
        cors: {
          origin: "*",
          credentials: true,
        },
      });

      // Middleware do Socket.IO para validação basica do cookie de autenticação (D-44)
      io.use((socket, nextMiddleware) => {
        try {
          const cookieHeader = socket.request.headers.cookie;
          if (cookieHeader) {
            const cookies = parseCookie(cookieHeader);
            socket.data.sessionToken = cookies.libmork_session;
          }
          return nextMiddleware();
        } catch (err) {
          console.error("[Socket Middleware Error]:", err);
          return nextMiddleware();
        }
      });

      io.on("connection", (socket) => {
        // Entrar na sala de uma campanha
        socket.on("join-campaign", ({ campaignId, user, actorId, role }) => {
          if (!campaignId) return;
          const room = `campaign:${campaignId}`;
          socket.join(room);
          socket.data.campaignId = campaignId;
          socket.data.user = user;
          socket.data.actorId = actorId;
          socket.data.role = role || "player";

          if (!campaignPresence.has(campaignId)) {
            campaignPresence.set(campaignId, new Map());
          }
          const roomPresence = campaignPresence.get(campaignId);

          const userId = user?.id || socket.id;
          roomPresence.set(userId, {
            userId,
            userName: user?.name || "Participante",
            actorId: actorId || null,
            role: role || "player",
            online: true,
            socketId: socket.id,
            updatedAt: new Date().toISOString(),
          });

          // Notifica todos na sala com a lista de presença atualizada (online e offline)
          const presenceList = Array.from(roomPresence.values());
          io.to(room).emit("presence-update", { campaignId, presence: presenceList });

          // Notifica observadores multi-campanha quando o mestre fica online
          if ((role || "player") === "master") {
            const statusPayload = { campaignId, masterOnline: true };
            io.to(`campaign-watch:${campaignId}`).emit("campaign:master-status", statusPayload);
            io.to(room).emit("campaign:master-status", statusPayload);
          }

          // Envia mundo ativo atual para late-joiners
          if (campaignActiveWorlds.has(campaignId) && campaignActiveWorlds.get(campaignId)) {
            socket.emit("campaign:world-state", {
              campaignId,
              world: campaignActiveWorlds.get(campaignId),
            });
          }

          // Envia estado de áudio para late-joiners se houver faixas ou reprodução ativa (Issue #60)
          if (campaignAudioStates.has(campaignId)) {
            const audioState = campaignAudioStates.get(campaignId);
            socket.emit("audio:track-state", {
              campaignId,
              tracks: Array.from(audioState.tracks.values()),
              playingTrackIds: Array.from(audioState.playingTrackIds),
              playingTrackId: Array.from(audioState.playingTrackIds)[0] || null,
              playingAt:
                audioState.playingAts.size > 0
                  ? Array.from(audioState.playingAts.values())[0]
                  : null,
              loopTrackIds: Array.from(audioState.loopTrackIds),
            });
          }

          // Envia estado de asset ativo para late-joiners se houver (Issue #61)
          if (campaignActiveAssets.has(campaignId) && campaignActiveAssets.get(campaignId)) {
            socket.emit("campaign:asset-state", {
              campaignId,
              asset: campaignActiveAssets.get(campaignId),
            });
          }
        });

        // Atualização de status de personagem em tempo real (HP, Mana, XP, Condições) - RF-025, RF-049
        socket.on("update-actor-status", (payload) => {
          if (!payload) return;
          if (payload.campaignId && socket.rooms.has(`campaign:${payload.campaignId}`)) {
            io.to(`campaign:${payload.campaignId}`).emit("actor-status-updated", payload);
          }
        });

        // Evento de rolagem de dados em tempo real - RF-041, RF-046
        socket.on("roll-dice", (rollData) => {
          if (!rollData) return;
          if (rollData.campaignId) {
            io.to(`campaign:${rollData.campaignId}`).emit("dice-rolled", {
              ...rollData,
              senderSocketId: socket.id,
            });
          }
        });

        // Configurações de Dados 3D da Campanha (Issue #74)
        socket.on("campaign:dice3d-settings-update", (payload) => {
          if (
            !payload ||
            !payload.campaignId ||
            !socket.rooms.has("campaign:" + payload.campaignId)
          )
            return;
          io.to(`campaign:${payload.campaignId}`).emit("campaign:dice3d-settings-updated", payload);
        });

        // Eventos do Motor de Combate (Fase 4 - RF-039, RF-040, RF-041, RF-047, RF-066)
        socket.on("update-combat-state", (combatState) => {
          if (!combatState) return;
          if (combatState.campaignId && socket.rooms.has(`campaign:${combatState.campaignId}`)) {
            const revision =
              Math.max(
                campaignCombatRevisions.get(combatState.campaignId) || 0,
                Number(combatState.revision) || 0,
              ) + 1;
            campaignCombatRevisions.set(combatState.campaignId, revision);
            io.to(`campaign:${combatState.campaignId}`).emit("combat-state-updated", {
              ...combatState,
              revision,
              updatedAt: Date.now(),
            });
          }
        });

        socket.on("request-initiative-roll", (payload) => {
          if (!payload) return;
          if (payload.campaignId)
            io.to(`campaign:${payload.campaignId}`).emit("initiative-roll-requested", payload);
        });

        socket.on("request-defense-reaction", (reactionPrompt) => {
          if (!reactionPrompt) return;
          if (reactionPrompt.campaignId)
            io.to(`campaign:${reactionPrompt.campaignId}`).emit(
              "defense-reaction-requested",
              reactionPrompt,
            );
        });

        socket.on("respond-defense-reaction", (responsePayload) => {
          if (!responsePayload) return;
          if (responsePayload.campaignId)
            io.to(`campaign:${responsePayload.campaignId}`).emit(
              "defense-reaction-responded",
              responsePayload,
            );
        });

        // Eventos de Duelo P2P (Fase 5 - RF-069, D-45)
        socket.on("request-duel-invite", (invitePayload) => {
          if (!invitePayload) return;
          if (invitePayload.campaignId)
            io.to(`campaign:${invitePayload.campaignId}`).emit(
              "duel-invite-requested",
              invitePayload,
            );
        });

        socket.on("respond-duel-invite", (responsePayload) => {
          if (!responsePayload) return;
          if (responsePayload.campaignId)
            io.to(`campaign:${responsePayload.campaignId}`).emit(
              "duel-invite-responded",
              responsePayload,
            );
        });

        socket.on("update-duel-state", (duelState) => {
          if (!duelState) return;
          if (duelState.campaignId)
            io.to(`campaign:${duelState.campaignId}`).emit("duel-state-updated", duelState);
        });

        socket.on("finish-duel", (finishPayload) => {
          if (!finishPayload) return;
          if (finishPayload.campaignId)
            io.to(`campaign:${finishPayload.campaignId}`).emit("duel-finished", finishPayload);
        });

        // Logs da Campanha (Issue #13 - Alta Prioridade 1)
        socket.on("toggle-establishment", (payload) => {
          if (!payload || !payload.campaignId) return;
          io.to(`campaign:${payload.campaignId}`).emit("establishment-status-updated", payload);
        });

        socket.on("world-time-updated", (payload) => {
          if (!payload || !payload.campaignId) return;
          io.to(`campaign:${payload.campaignId}`).emit("world-time-updated", payload);
        });

        socket.on("establishment-inventory-updated", (payload) => {
          if (!payload || !payload.campaignId) return;
          io.to(`campaign:${payload.campaignId}`).emit("establishment-inventory-updated", payload);
        });

        // Árvore de Habilidades de Classe (alocação, ativação, respec e pontos extras)
        socket.on("skill-tree-updated", (payload) => {
          if (!payload || !payload.campaignId) return;
          io.to(`campaign:${payload.campaignId}`).emit("skill-tree-updated", {
            campaignId: payload.campaignId,
            characterId: payload.characterId ?? null,
            action: payload.action ?? "updated",
            summary: payload.summary ?? null,
            bonusSkillPoints: payload.bonusSkillPoints,
            log: payload.log ?? null,
          });
        });

        // Mudança de cena do escudo do mestre (Issue #86 — Fase 1)
        socket.on("scene-changed", (payload) => {
          if (!payload || !payload.campaignId) return;
          io.to(`campaign:${payload.campaignId}`).emit("scene-changed", payload);
        });

        socket.on("create-campaign-log", (payload) => {
          if (!payload || !payload.campaignId || !payload.log) return;
          io.to(`campaign:${payload.campaignId}`).emit("campaign-log-created", payload);
        });

        socket.on("update-campaign-log", (payload) => {
          if (!payload || !payload.campaignId || !payload.log) return;
          io.to(`campaign:${payload.campaignId}`).emit("campaign-log-updated", payload);
        });

        // Inventário de Personagem (Issue #13 - Alta Prioridade 2)
        socket.on("notify-character-inventory-change", (payload) => {
          if (!payload || !payload.campaignId || !payload.characterId) return;
          io.to(`campaign:${payload.campaignId}`).emit("character-inventory-changed", payload);
        });

        // Convites de Campanha (Issue #13 - Alta Prioridade 3)
        socket.on("notify-campaign-invite-created", (payload) => {
          if (!payload || !payload.campaignId || !payload.invite) return;
          io.to(`campaign:${payload.campaignId}`).emit("campaign-invite-created", payload);
        });

        socket.on("notify-campaign-invite-revoked", (payload) => {
          if (!payload || !payload.campaignId || !payload.inviteId) return;
          io.to(`campaign:${payload.campaignId}`).emit("campaign-invite-revoked", payload);
        });

        socket.on("join-qr-session", ({ qrSessionId }) => {
          if (!qrSessionId) return;
          socket.join(`qr:${qrSessionId}`);
        });

        socket.on("leave-qr-session", ({ qrSessionId }) => {
          if (!qrSessionId) return;
          socket.leave(`qr:${qrSessionId}`);
        });

        socket.on("qr-authorize-success", ({ qrSessionId, sessionToken, user }) => {
          if (!qrSessionId) return;
          io.to(`qr:${qrSessionId}`).emit("qr-authenticated", { sessionToken, user });
        });

        // Jukebox de Áudio — Issue #60
        socket.on("audio:track-add", (payload) => {
          if (!payload || !payload.campaignId || !payload.track) return;
          const state = getOrCreateAudioState(payload.campaignId);
          state.tracks.set(payload.track.id, payload.track);
          io.to(`campaign:${payload.campaignId}`).emit("audio:track-add", payload);
        });

        socket.on("audio:track-play", (payload) => {
          if (!payload || !payload.campaignId || !payload.trackId) return;
          const state = getOrCreateAudioState(payload.campaignId);
          state.playingTrackIds.add(payload.trackId);
          state.playingAts.set(payload.trackId, payload.playingAt || Date.now());
          io.to(`campaign:${payload.campaignId}`).emit("audio:track-play", payload);
        });

        socket.on("audio:track-pause", (payload) => {
          if (!payload || !payload.campaignId || !payload.trackId) return;
          const state = getOrCreateAudioState(payload.campaignId);
          state.playingTrackIds.delete(payload.trackId);
          state.playingAts.delete(payload.trackId);
          io.to(`campaign:${payload.campaignId}`).emit("audio:track-pause", payload);
        });

        socket.on("audio:track-loop", (payload) => {
          if (!payload || !payload.campaignId || !payload.trackId) return;
          const state = getOrCreateAudioState(payload.campaignId);
          if (payload.loop) {
            state.loopTrackIds.add(payload.trackId);
          } else {
            state.loopTrackIds.delete(payload.trackId);
          }
          io.to(`campaign:${payload.campaignId}`).emit("audio:track-loop", payload);
        });

        socket.on("audio:track-remove", (payload) => {
          if (!payload || !payload.campaignId || !payload.trackId) return;
          const state = getOrCreateAudioState(payload.campaignId);
          state.tracks.delete(payload.trackId);
          state.playingTrackIds.delete(payload.trackId);
          state.loopTrackIds.delete(payload.trackId);
          state.playingAts.delete(payload.trackId);
          io.to(`campaign:${payload.campaignId}`).emit("audio:track-remove", payload);
        });

        socket.on("audio:track-playlist", (payload) => {
          if (!payload || !payload.campaignId || !payload.trackIds) return;
          const state = getOrCreateAudioState(payload.campaignId);
          for (const trackId of payload.trackIds) {
            const track = state.tracks.get(trackId);
            if (track) {
              track.playlistId = payload.playlistId || null;
              track.playlistName = payload.playlistName || null;
            }
          }
          io.to(`campaign:${payload.campaignId}`).emit("audio:track-playlist", payload);
        });

        // Assets da Campanha — Issue #61
        socket.on("campaign:asset-activate", (payload) => {
          if (!payload || !payload.campaignId || !payload.asset) return;
          campaignActiveAssets.set(payload.campaignId, payload.asset);
          io.to(`campaign:${payload.campaignId}`).emit("campaign:asset-activated", payload);
        });

        socket.on("campaign:asset-deactivate", (payload) => {
          if (!payload || !payload.campaignId) return;
          campaignActiveAssets.delete(payload.campaignId);
          io.to(`campaign:${payload.campaignId}`).emit("campaign:asset-deactivated", payload);
        });

        // Mundo Ativo da Campanha & Observação Multi-Campanha (Ficha do Jogador)
        socket.on("campaign:world-select", (payload) => {
          if (!payload || !payload.campaignId) return;
          const { campaignId, world } = payload;
          if (world && world.id) {
            campaignActiveWorlds.set(campaignId, {
              id: world.id,
              name: world.name || "",
              coverUrl: world.coverUrl ?? null,
            });
          } else {
            campaignActiveWorlds.delete(campaignId);
          }
          const outPayload = {
            campaignId,
            world: campaignActiveWorlds.get(campaignId) || null,
          };
          io.to(`campaign:${campaignId}`).emit("campaign:world-selected", outPayload);
          io.to(`campaign-watch:${campaignId}`).emit("campaign:world-selected", outPayload);
        });

        socket.on("campaign:watch-contexts", (payload) => {
          const ids = Array.isArray(payload?.campaignIds)
            ? Array.from(
                new Set(
                  payload.campaignIds.filter((id) => typeof id === "string" && id.trim().length > 0),
                ),
              )
            : [];
          for (const cid of ids) {
            socket.join(`campaign-watch:${cid}`);
          }
          socket.emit("campaign:contexts-state", {
            states: ids.map((cid) => ({
              campaignId: cid,
              masterOnline: isMasterOnlineInCampaign(cid),
              activeWorld: campaignActiveWorlds.get(cid) || null,
            })),
          });
        });

        // Chat de Campanha em Tempo Real (Issue #62)
        socket.on("chat:join-group", ({ groupId }) => {
          if (!groupId) return;
          socket.join(`chat:${groupId}`);
        });

        socket.on("chat:leave-group", ({ groupId }) => {
          if (!groupId) return;
          socket.leave(`chat:${groupId}`);
        });

        socket.on("chat:send-message", (payload) => {
          if (!payload || !payload.groupId) return;
          io.to(`chat:${payload.groupId}`).emit("chat:new-message", payload);
        });

        socket.on("chat:poll-vote", (payload) => {
          if (!payload || !payload.groupId) return;
          io.to(`chat:${payload.groupId}`).emit("chat:poll-updated", payload);
        });

        socket.on("chat:poll-close", (payload) => {
          if (!payload || !payload.groupId) return;
          io.to(`chat:${payload.groupId}`).emit("chat:poll-closed", payload);
        });

        socket.on("chat:member-updated", (payload) => {
          if (!payload || !payload.groupId) return;
          io.to(`chat:${payload.groupId}`).emit("chat:member-updated", payload);
        });

        socket.on("chat:member-removed", (payload) => {
          if (!payload || !payload.groupId) return;
          io.to(`chat:${payload.groupId}`).emit("chat:member-removed", payload);
        });

        // Sessões agendadas em tempo real (Issue #63)
        socket.on("session:publish", (payload) => {
          if (!payload || !payload.campaignId) return;
          io.to(`campaign:${payload.campaignId}`).emit("session:published", payload);
        });

        socket.on("session:apply", (payload) => {
          if (!payload || !payload.campaignId) return;
          io.to(`campaign:${payload.campaignId}`).emit("session:applied", payload);
        });

        socket.on("session:confirm", (payload) => {
          if (!payload || !payload.campaignId) return;
          io.to(`campaign:${payload.campaignId}`).emit("session:confirmed", payload);
        });

        socket.on("session:cancel", (payload) => {
          if (!payload || !payload.campaignId) return;
          io.to(`campaign:${payload.campaignId}`).emit("session:cancelled", payload);
        });

        // Fallout 2d20 — Realtime AP Pool e Rolagens
        socket.on("fallout:ap-update", (payload) => {
          if (!payload || !payload.campaignId) return;
          io.to(`campaign:${payload.campaignId}`).emit("fallout:ap-updated", payload);
        });

        socket.on("fallout:roll-dice", (payload) => {
          if (!payload || !payload.campaignId) return;
          io.to(`campaign:${payload.campaignId}`).emit("fallout:dice-rolled", payload);
        });

        socket.on("fallout:radiation-update", (payload) => {
          if (!payload || !payload.campaignId) return;
          io.to(`campaign:${payload.campaignId}`).emit("fallout:radiation-updated", payload);
        });

        // Canal namespaced genérico de plugins (Issue #121)
        socket.on("plugin:emit", (envelope) => {
          if (!envelope || typeof envelope !== "object" || Array.isArray(envelope)) return;
          const { campaignId, systemId, event, payload } = envelope;

          if (
            typeof campaignId !== "string" ||
            campaignId.trim().length === 0 ||
            campaignId.length > 128
          ) {
            return;
          }

          const room = `campaign:${campaignId}`;
          if (!socket.rooms.has(room)) return;

          if (typeof systemId !== "string" || !PLUGIN_SYSTEM_ID_REGEX.test(systemId)) {
            return;
          }

          if (typeof event !== "string" || !PLUGIN_EVENT_NAME_REGEX.test(event)) {
            return;
          }

          try {
            const normalizedPayload = payload === undefined ? null : payload;
            const serialized = JSON.stringify(normalizedPayload);
            if (
              typeof serialized !== "string" ||
              Buffer.byteLength(serialized, "utf8") > MAX_PLUGIN_PAYLOAD_BYTES
            ) {
              return;
            }

            io.to(room).emit("plugin:event", {
              campaignId,
              systemId,
              event,
              payload: normalizedPayload,
              senderSocketId: socket.id,
              timestamp: new Date().toISOString(),
            });
          } catch {
            // Ignora payloads não serializáveis em JSON
          }
        });

        // Sair explicitamente de uma campanha
        socket.on("leave-campaign", ({ campaignId }) => {
          if (!campaignId) return;
          socket.leave(`campaign:${campaignId}`);
          handleDisconnect(socket, campaignId);
        });

        // Desconexão do socket
        socket.on("disconnect", () => {
          if (socket.data.campaignId) {
            handleDisconnect(socket, socket.data.campaignId);
          }
        });
      });

      function handleDisconnect(socket, campaignId) {
        const roomPresence = campaignPresence.get(campaignId);
        if (!roomPresence) return;

        const userId = socket.data.user?.id;
        for (const [id, entry] of roomPresence.entries()) {
          if (entry.socketId === socket.id || (userId && entry.userId === userId)) {
            entry.online = false;
            entry.socketId = null;
            entry.updatedAt = new Date().toISOString();
          }
        }

        const presenceList = Array.from(roomPresence.values());
        io.to(`campaign:${campaignId}`).emit("presence-update", {
          campaignId,
          presence: presenceList,
        });

        if (socket.data.role === "master") {
          const statusPayload = {
            campaignId,
            masterOnline: isMasterOnlineInCampaign(campaignId),
          };
          io.to(`campaign-watch:${campaignId}`).emit("campaign:master-status", statusPayload);
          io.to(`campaign:${campaignId}`).emit("campaign:master-status", statusPayload);
        }
      }

      httpServer.listen(port, () => {
        console.log(
          `> Libmork Server rodando com suporte WebSockets em http://${hostname}:${port}`,
        );
      });
    });
  })
  .catch((err) => {
    console.error("Erro ao inicializar o servidor:", err);
    process.exit(1);
  });
