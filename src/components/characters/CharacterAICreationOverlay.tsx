"use client";

import { FormEvent, KeyboardEvent, ReactNode, useEffect, useRef, useState } from "react";
import { ArrowLeft, Check, MessageCircle, Send, Sparkles, X } from "lucide-react";
import { Button } from "@/components/ui";
import { ATTRIBUTES } from "@/lib/utils/constants";
import type { Attribute } from "@/lib/utils/constants";

export type AICreationDraft = {
  name?: string;
  description?: string;
  raceId?: string | null;
  classId?: string | null;
  attributes?: Partial<Record<Attribute, number>>;
  skills?: string[];
  spells?: string[];
};

export type AICreationPreview = {
  name: string;
  description: string;
  raceId: string | null;
  classId: string | null;
  attributes: Record<Attribute, number>;
  skills: string[];
  spells: string[];
  raceName: string | null;
  raceDescription: string | null;
  className: string | null;
  classDescription: string | null;
  skillNames: Array<string | null>;
  spellNames: Array<string | null>;
  equipment: string[];
};

type ChatMessage = {
  role: "user" | "assistant";
  content: string;
  suggestion?: AICreationDraft | null;
  suggestionLabels?: string[];
  suggestionStatus?: "accepted" | "rejected";
};

const CREATIVE_STARTERS = [
  "Tenho só uma ideia vaga. Me ajude a descobrir quem é esse personagem.",
  "Crie alguém improvável: um herói com um grande talento e uma falha divertida.",
  "Quero um personagem sombrio, mas com um motivo para continuar lutando.",
  "Surpreenda-me com um aventureiro excêntrico e uma história marcante.",
];

const ATTRIBUTE_LABELS: Record<Attribute, string> = {
  forca: "Força",
  destreza: "Destreza",
  vigor: "Vigor",
  inteligencia: "Inteligência",
  empatia: "Empatia",
  sorte: "Sorte",
};

export function CharacterAICreationOverlay({
  draft,
  onClose,
  onAcceptSuggestion,
  onApplyPreview,
}: {
  draft: AICreationDraft;
  onClose: () => void;
  onAcceptSuggestion: (suggestion: AICreationDraft) => void;
  onApplyPreview: (preview: AICreationPreview) => void;
}) {
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      role: "assistant",
      content:
        "Vamos criar seu personagem juntos. Conte uma ideia, um desejo ou até uma dúvida. A cada sugestão, você escolhe se quer aceitar ou descartar; no final, preparo a ficha completa para você revisar.",
    },
  ]);
  const [input, setInput] = useState("");
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<AICreationPreview | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const userMessages = messages.filter((message) => message.role === "user");

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, isBusy]);

  async function requestChat(action: "respond" | "preview", nextMessages: ChatMessage[]) {
    setIsBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/characters/creation-chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          action,
          draft: {
            name: draft.name,
            description: draft.description,
            raceId: draft.raceId,
            classId: draft.classId,
            attributes: draft.attributes,
            skills: draft.skills,
            spells: draft.spells,
          },
          messages: (nextMessages.length > 24
            ? [nextMessages[0], ...nextMessages.slice(-23)]
            : nextMessages
          ).map((message) => {
            const acceptedSuggestion = message.suggestion
              ? `\n[Sugestão: ${(message.suggestionLabels ?? []).join("; ").slice(0, 320)}. Decisão do jogador: ${message.suggestionStatus ?? "pendente"}.]`
              : "";
            const content = message.suggestion ? message.content.slice(0, 700) : message.content;
            return {
              role: message.role,
              content: `${content}${acceptedSuggestion}`.slice(0, 1200),
            };
          }),
        }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) {
        setError(result.error || "Não foi possível falar com a IA. Tente novamente.");
        return false;
      }
      if (action === "preview") {
        setPreview(result.data.preview as AICreationPreview);
        setMessages([
          ...nextMessages,
          { role: "assistant", content: result.data.reply || "A ficha está pronta para revisão." },
        ]);
      } else {
        setMessages([
          ...nextMessages,
          {
            role: "assistant",
            content: result.data.reply,
            suggestion: result.data.suggestion,
            suggestionLabels: result.data.suggestionLabels,
          },
        ]);
      }
      return true;
    } catch {
      setError("A geração demorou ou a conexão com a IA foi interrompida. Tente novamente.");
      return false;
    } finally {
      setIsBusy(false);
    }
  }

  async function sendMessage(messageText: string) {
    const content = messageText.trim();
    if (!content || isBusy) return;
    setInput("");
    const nextMessages = [...messages, { role: "user" as const, content }];
    setMessages(nextMessages);
    const sent = await requestChat("respond", nextMessages);
    if (!sent) setInput(content);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await sendMessage(input);
  }

  function handleInputKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void sendMessage(input);
    }
  }

  async function createPreview() {
    const instruction =
      "Com base na conversa e nas sugestões que aceitei, complete todos os campos da ficha e gere a prévia final.";
    const nextMessages = [...messages, { role: "user" as const, content: instruction }];
    setMessages(nextMessages);
    await requestChat("preview", nextMessages);
  }

  function setSuggestionStatus(index: number, status: "accepted" | "rejected") {
    const suggestion = messages[index].suggestion;
    if (status === "accepted" && suggestion) onAcceptSuggestion(suggestion);
    setMessages((current) =>
      current.map((message, messageIndex) =>
        messageIndex === index ? { ...message, suggestionStatus: status } : message,
      ),
    );
  }

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 p-2 backdrop-blur-sm sm:p-5"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !isBusy) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="ai-creation-title"
        className="flex h-[min(94vh,900px)] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-purple-800/60 bg-gray-950 text-gray-100 shadow-[0_0_60px_rgba(88,28,135,0.35)]"
      >
        <header className="flex shrink-0 items-center justify-between border-b border-gray-800 bg-gray-900/90 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-purple-900/50 text-purple-200">
              <Sparkles size={20} />
            </span>
            <div>
              <h2 id="ai-creation-title" className="font-bold text-white">
                Criação com IA
              </h2>
              <p className="text-xs text-gray-400">
                Converse, aceite sugestões e revise as sete fases
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Fechar criação com IA"
            disabled={isBusy}
            onClick={onClose}
            className="rounded-lg p-2 text-gray-400 transition hover:bg-gray-800 hover:text-white disabled:opacity-50"
          >
            <X size={20} />
          </button>
        </header>

        {preview ? (
          <div className="flex min-h-0 flex-1 flex-col">
            <div className="flex items-center justify-between border-b border-gray-800 px-4 py-3 sm:px-6">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-purple-300">
                  Prévia completa
                </p>
                <h3 className="mt-1 text-xl font-bold text-white">{preview.name}</h3>
              </div>
              <Button variant="secondary" onClick={() => setPreview(null)} className="gap-2">
                <ArrowLeft size={16} /> Voltar ao chat
              </Button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-6">
              <div className="grid gap-3 lg:grid-cols-2">
                <PreviewPhase number="1" title="Básico">
                  <p className="font-semibold text-white">{preview.name}</p>
                  <p className="mt-1 whitespace-pre-line text-sm leading-relaxed text-gray-300">
                    {preview.description}
                  </p>
                </PreviewPhase>
                <PreviewPhase number="2" title="Raça">
                  <p className="font-semibold text-white">
                    {preview.raceName || "Sem raça selecionada"}
                  </p>
                  <p className="mt-1 text-sm text-gray-300">{preview.raceDescription || ""}</p>
                </PreviewPhase>
                <PreviewPhase number="3" title="Classe e equipamento">
                  <p className="font-semibold text-white">
                    {preview.className || "Sem classe selecionada"}
                  </p>
                  <p className="mt-1 text-sm text-gray-300">{preview.classDescription || ""}</p>
                  <p className="mt-2 text-xs font-semibold uppercase text-gray-400">
                    Equipamento inicial
                  </p>
                  <p className="text-sm text-gray-300">
                    {preview.equipment.join(", ") || "Definido pelas regras do personagem"}
                  </p>
                </PreviewPhase>
                <PreviewPhase number="4" title="Atributos">
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {ATTRIBUTES.map((attribute) => (
                      <div
                        key={attribute}
                        className="rounded-lg border border-gray-800 bg-gray-950 p-2"
                      >
                        <span className="block text-xs text-gray-400">
                          {ATTRIBUTE_LABELS[attribute]}
                        </span>
                        <span className="text-lg font-bold text-purple-200">
                          {preview.attributes[attribute]}
                        </span>
                      </div>
                    ))}
                  </div>
                  <p className="mt-2 text-xs text-gray-400">
                    Total:{" "}
                    {ATTRIBUTES.reduce((sum, attribute) => sum + preview.attributes[attribute], 0)}{" "}
                    pontos
                  </p>
                </PreviewPhase>
                <PreviewPhase number="5" title="Perícias treinadas">
                  <p className="text-sm text-gray-200">
                    {preview.skillNames.filter(Boolean).join(", ") || "Nenhuma selecionada"}
                  </p>
                </PreviewPhase>
                <PreviewPhase number="6" title="Magias">
                  <p className="text-sm text-gray-200">
                    {preview.spellNames.filter(Boolean).join(", ") ||
                      "Nenhuma magia de 1º círculo selecionada"}
                  </p>
                </PreviewPhase>
                <PreviewPhase number="7" title="Revisão final">
                  <p className="text-sm text-gray-300">
                    {preview.name} · {preview.raceName || "Raça não definida"} ·{" "}
                    {preview.className || "Classe não definida"}
                  </p>
                  <p className="mt-1 text-xs text-gray-400">
                    Confira tudo antes de aplicar. Você ainda pode editar cada fase no wizard.
                  </p>
                </PreviewPhase>
              </div>
              {error && <ErrorMessage message={error} />}
            </div>
            <footer className="flex shrink-0 flex-wrap justify-end gap-3 border-t border-gray-800 bg-gray-900/70 px-4 py-3 sm:px-6">
              <Button variant="secondary" disabled={isBusy} onClick={onClose}>
                Descartar ficha
              </Button>
              <Button disabled={isBusy} onClick={() => onApplyPreview(preview)} className="gap-2">
                <Check size={16} /> Usar ficha e revisar
              </Button>
            </footer>
          </div>
        ) : (
          <>
            <div className="flex min-h-0 flex-1 flex-col">
              <div className="min-h-0 flex-1 overflow-y-auto px-4 py-5 sm:px-6">
                <div className="mx-auto flex max-w-4xl flex-col gap-4">
                  {messages.map((message, index) => (
                    <div
                      key={`${index}-${message.role}`}
                      className={`flex ${message.role === "user" ? "justify-end" : "justify-start"}`}
                    >
                      <div
                        className={`max-w-[92%] rounded-2xl px-4 py-3 sm:max-w-[82%] ${message.role === "user" ? "rounded-br-md bg-purple-700 text-white" : "rounded-bl-md border border-gray-800 bg-gray-900 text-gray-100"}`}
                      >
                        {message.role === "assistant" && (
                          <p className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-purple-300">
                            <MessageCircle size={13} /> Assistente Libmork
                          </p>
                        )}
                        <p className="whitespace-pre-line text-sm leading-relaxed">
                          {message.content}
                        </p>
                        {message.suggestion && (
                          <div className="mt-3 rounded-xl border border-purple-800/60 bg-purple-950/30 p-3">
                            <p className="text-xs font-semibold uppercase tracking-wide text-purple-200">
                              Sugestão de preenchimento
                            </p>
                            {message.suggestionLabels?.length ? (
                              <ul className="mt-2 space-y-1 text-xs text-gray-200">
                                {message.suggestionLabels.map((label) => (
                                  <li key={label}>• {label}</li>
                                ))}
                              </ul>
                            ) : (
                              <p className="mt-2 text-xs text-gray-300">
                                A IA sugeriu ajustes para a ficha.
                              </p>
                            )}
                            {message.suggestionStatus ? (
                              <p
                                className={`mt-3 text-xs font-semibold ${message.suggestionStatus === "accepted" ? "text-emerald-300" : "text-gray-400"}`}
                              >
                                {message.suggestionStatus === "accepted"
                                  ? "Sugestão aceita e aplicada ao rascunho."
                                  : "Sugestão descartada."}
                              </p>
                            ) : (
                              <div className="mt-3 flex flex-wrap gap-2">
                                <button
                                  type="button"
                                  onClick={() => setSuggestionStatus(index, "accepted")}
                                  className="rounded-lg bg-emerald-700/80 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-600"
                                >
                                  Aceitar sugestão
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setSuggestionStatus(index, "rejected")}
                                  className="rounded-lg border border-gray-700 px-3 py-1.5 text-xs text-gray-300 hover:bg-gray-800"
                                >
                                  Descartar
                                </button>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                  {isBusy && (
                    <div className="flex justify-start">
                      <div className="rounded-2xl rounded-bl-md border border-gray-800 bg-gray-900 px-4 py-3 text-sm text-purple-200">
                        <span className="inline-flex items-center gap-2">
                          <Sparkles size={15} className="animate-pulse" /> Pensando na ficha...
                        </span>
                      </div>
                    </div>
                  )}
                  <div ref={messagesEndRef} />
                </div>
              </div>

              {userMessages.length < 2 && (
                <div className="shrink-0 border-t border-gray-800/70 px-4 py-3 sm:px-6">
                  <p className="mb-2 text-xs font-semibold text-gray-400">Ideias para começar</p>
                  <div className="flex gap-2 overflow-x-auto pb-1">
                    {CREATIVE_STARTERS.map((starter) => (
                      <button
                        key={starter}
                        type="button"
                        disabled={isBusy}
                        onClick={() => void sendMessage(starter)}
                        className="shrink-0 rounded-xl border border-gray-700 bg-gray-900 px-3 py-2 text-left text-xs text-gray-200 transition hover:border-purple-500 hover:text-white disabled:opacity-50"
                      >
                        {starter}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {error && (
                <div className="px-4 sm:px-6">
                  <ErrorMessage message={error} />
                </div>
              )}

              <form
                onSubmit={(event) => void handleSubmit(event)}
                className="flex shrink-0 items-end gap-3 border-t border-gray-800 bg-gray-900/80 px-4 py-3 sm:px-6"
              >
                <textarea
                  value={input}
                  onChange={(event) => setInput(event.target.value.slice(0, 800))}
                  onKeyDown={handleInputKeyDown}
                  rows={2}
                  maxLength={800}
                  disabled={isBusy}
                  aria-label="Mensagem para a IA"
                  placeholder="Conte mais sobre a ideia... (Enter envia, Shift+Enter quebra linha)"
                  className="max-h-36 min-h-12 flex-1 resize-y rounded-xl border border-gray-700 bg-gray-950 px-4 py-3 text-sm text-white placeholder:text-gray-500 focus:border-purple-500 focus:outline-none disabled:opacity-60"
                />
                <button
                  type="submit"
                  disabled={isBusy || !input.trim()}
                  aria-label="Enviar mensagem"
                  className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-purple-700 text-white transition hover:bg-purple-600 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Send size={18} />
                </button>
              </form>
            </div>
            <footer className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-gray-800 px-4 py-3 sm:px-6">
              <p className="text-xs text-gray-500">
                Sugestões só entram na ficha quando você as aceita.
              </p>
              <Button
                disabled={isBusy || userMessages.length === 0}
                onClick={() => void createPreview()}
                className="gap-2"
              >
                <Sparkles size={16} /> Prévia das sete fases
              </Button>
            </footer>
          </>
        )}
      </section>
    </div>
  );
}

function PreviewPhase({
  number,
  title,
  children,
}: {
  number: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="rounded-xl border border-gray-800 bg-gray-900/70 p-4">
      <h4 className="mb-3 flex items-center gap-2 text-sm font-semibold text-white">
        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-purple-900/60 text-xs text-purple-200">
          {number}
        </span>
        {title}
      </h4>
      {children}
    </section>
  );
}

function ErrorMessage({ message }: { message: string }) {
  return (
    <p
      role="alert"
      className="my-3 rounded-lg border border-red-800 bg-red-950/50 p-3 text-sm text-red-200"
    >
      {message}
    </p>
  );
}
