"use client";

import { useChat } from "@ai-sdk/react";
import { ActionIcon, Button, NativeSelect, Textarea } from "@mantine/core";
import { DefaultChatTransport } from "ai";
import {
  ArrowUp,
  MessageSquare,
  Mic,
  MicOff,
  Square,
  X,
  Plus,
  Trash2,
} from "lucide-react";
import { Popover } from "radix-ui";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import {
  Conversation,
  ConversationContent,
} from "@/components/ai-elements/conversation";
import {
  assistantPages,
  assistantPageSchema,
  MAX_CHAT_REQUEST_BYTES,
} from "@/lib/assistant";
import { withBasePath } from "@/lib/base-path";
import { cn } from "@/lib/utils";
import type { AssistantMessage } from "@/services/assistant";
import { useVoice } from "./use-voice";
import { useConversations } from "./use-conversations";

export function Assistant({ userId }: { userId: string }) {
  const t = useTranslations("assistant");
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const transport = useMemo(
    () =>
      new DefaultChatTransport<AssistantMessage>({
        api: withBasePath("/api/assistant/chat"),
        prepareSendMessagesRequest: ({ messages }) => {
          const turns = messages
            .flatMap(({ id, role, parts }) =>
              role === "system"
                ? []
                : [
                    {
                      id,
                      role,
                      parts: parts
                        .filter((part) => part.type === "text")
                        .slice(0, 8)
                        .map(({ text }) => ({
                          type: "text",
                          text: text.slice(0, 6000),
                        })),
                    },
                  ],
            )
            .filter((message) => message.parts.length > 0)
            .slice(-24);
          const encoder = new TextEncoder();
          while (
            turns.length > 1 &&
            encoder.encode(JSON.stringify({ messages: turns })).byteLength >
              MAX_CHAT_REQUEST_BYTES
          ) {
            turns.shift();
          }
          return { body: { messages: turns } };
        },
      }),
    [],
  );
  const {
    messages,
    setMessages,
    sendMessage,
    status,
    error,
    stop,
    clearError,
  } = useChat<AssistantMessage>({
    transport,
    onFinish: ({ message, isAbort, isError }) => {
      if (isAbort || isError) return;
      for (const part of message.parts) {
        if (
          part.type === "tool-navigate" &&
          part.state === "output-available"
        ) {
          const page = assistantPageSchema.safeParse(part.output.page);
          if (page.success) router.push(assistantPages[page.data]);
        }
      }
    },
  });
  const textBusy = status === "streaming" || status === "submitted";
  const voice = useVoice({
    onTurn: ({ id, role, text }, beforeIds) =>
      setMessages((previous) => {
        const message: AssistantMessage = {
          id,
          role,
          parts: [{ type: "text", text }],
        };
        if (!beforeIds && previous.some((entry) => entry.id === id))
          return previous.map((entry) => (entry.id === id ? message : entry));
        const ordered = previous.filter((entry) => entry.id !== id);
        const before = ordered.findIndex((entry) =>
          beforeIds?.includes(entry.id),
        );
        ordered.splice(before === -1 ? ordered.length : before, 0, message);
        return ordered.slice(-100);
      }),
    onNavigate: (page) => router.push(assistantPages[page]),
  });
  const busy = textBusy || voice.busy;
  const displayedMessages: AssistantMessage[] = voice.preview
    ? [
        ...messages,
        {
          id: voice.preview.id + ":preview",
          role: voice.preview.role,
          parts: [{ type: "text", text: voice.preview.text }],
        },
      ]
    : messages;
  const savedTurns = useMemo(
    () =>
      messages
        .flatMap((message) => {
          if (message.role === "system") return [];
          const text = message.parts
            .filter((part) => part.type === "text")
            .map((part) => part.text)
            .join("\n")
            .slice(0, 6000);
          return text.trim() && text !== "…"
            ? [{ id: message.id, role: message.role, text }]
            : [];
        })
        .slice(-100),
    [messages],
  );
  const history = useConversations(open, userId, savedTurns, (turns) => {
    setDraft("");
    clearError();
    setMessages(
      turns.map((turn) => ({
        id: turn.id,
        role: turn.role,
        parts: [{ type: "text", text: turn.text }],
      })),
    );
  });
  const historyLocked = !history.ready || busy || history.status === "saving";
  const conflict = history.status === "conflict";

  return (
    <Popover.Root
      open={open}
      onOpenChange={(value) => {
        setOpen(value);
        if (!value) {
          voice.stop();
          void history.save();
        }
      }}
    >
      <Popover.Trigger asChild>
        <Button
          aria-label={t("open")}
          className="min-h-11 bg-primary text-primary-foreground hover:bg-primary/90 md:fixed md:right-5 md:bottom-12 md:z-50 md:shadow-lg"
          leftSection={<MessageSquare aria-hidden="true" className="size-4" />}
          radius="xl"
          size="md"
          type="button"
        >
          {t("title")}
        </Button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="end"
          side="top"
          sideOffset={12}
          onInteractOutside={(event) => event.preventDefault()}
          className="z-50 flex h-[min(38rem,calc(100dvh-8rem))] w-[min(26rem,calc(100vw-2rem))] flex-col overflow-hidden rounded-xl border border-border bg-background text-foreground shadow-2xl"
          aria-label={t("title")}
        >
          <header className="flex items-center justify-between border-b border-border px-5 py-4">
            <div>
              <h2 className="text-sm font-semibold">{t("title")}</h2>
              <p className="mt-1 text-xs text-muted-foreground">
                {t("subtitle")}
              </p>
            </div>
            <Popover.Close asChild>
              <ActionIcon variant="subtle" size="lg" aria-label={t("close")}>
                <X aria-hidden="true" size={18} />
              </ActionIcon>
            </Popover.Close>
          </header>
          <div className="space-y-2 border-b border-border px-4 py-3">
            <div className="flex items-center gap-2">
              <NativeSelect
                aria-label={t("conversations")}
                value={history.id}
                disabled={historyLocked}
                className="min-w-0 flex-1"
                onChange={(event) => {
                  voice.stop();
                  void history.open(event.target.value);
                }}
              >
                {!history.id && (
                  <option value="">{t("newConversation")}</option>
                )}
                {history.conversations.map((row) => (
                  <option key={row.id} value={row.id}>
                    {row.title || t("newConversation")}
                  </option>
                ))}
              </NativeSelect>
              <ActionIcon
                type="button"
                variant="default"
                size="lg"
                aria-label={t("newConversation")}
                title={t("newConversation")}
                disabled={historyLocked || conflict}
                onClick={() => {
                  voice.stop();
                  void history.open();
                }}
              >
                <Plus aria-hidden="true" size={18} />
              </ActionIcon>
              <ActionIcon
                type="button"
                variant="subtle"
                size="lg"
                aria-label={t("deleteConversation")}
                title={t("deleteConversation")}
                disabled={historyLocked || conflict}
                onClick={() => {
                  if (window.confirm(t("deleteConfirm"))) {
                    voice.stop();
                    void history.remove();
                  }
                }}
              >
                <Trash2 aria-hidden="true" size={18} />
              </ActionIcon>
            </div>
            <p role="status" className="text-xs text-muted-foreground">
              {t(`historyStatus.${history.status}`)}
            </p>
            {history.status === "error" && (
              <Button
                type="button"
                variant="default"
                size="sm"
                onClick={() => void history.retry()}
              >
                {t("retryHistory")}
              </Button>
            )}
            {conflict && (
              <Button
                type="button"
                variant="default"
                size="sm"
                disabled={busy}
                onClick={() => {
                  if (window.confirm(t("reloadConfirm"))) {
                    voice.stop();
                    void history.reload();
                  }
                }}
              >
                {t("reloadHistory")}
              </Button>
            )}
          </div>
          <Conversation aria-label={t("conversation")}>
            <ConversationContent>
              {displayedMessages.length === 0 && (
                <p className="py-6 text-sm text-muted-foreground">
                  {t("empty")}
                </p>
              )}
              {displayedMessages.map((message) => (
                <div
                  key={message.id}
                  className={cn(
                    "flex flex-col gap-2 text-sm",
                    message.role === "user" && "items-end",
                  )}
                >
                  <span className="text-xs text-muted-foreground">
                    {message.role === "user" ? t("you") : t("title")}
                  </span>
                  {message.parts.map((part, index) => {
                    if (part.type === "text")
                      return (
                        <p
                          key={index}
                          className={cn(
                            "whitespace-pre-wrap break-words leading-relaxed",
                            message.role === "user" &&
                              "max-w-[90%] rounded-lg bg-secondary px-3 py-2",
                          )}
                        >
                          {part.text}
                        </p>
                      );
                    if (part.type.startsWith("tool-"))
                      return (
                        <span
                          key={index}
                          className="text-xs text-muted-foreground"
                        >
                          {t("tool")}
                        </span>
                      );
                    return null;
                  })}
                </div>
              ))}
              {busy && (
                <p role="status" className="text-xs text-muted-foreground">
                  {t("thinking")}
                </p>
              )}
            </ConversationContent>
          </Conversation>
          <footer className="border-t border-border p-4">
            {error && (
              <p role="alert" className="mb-3 text-sm text-destructive">
                {t("error")}
              </p>
            )}
            {voice.error && (
              <p role="alert" className="mb-3 text-sm text-destructive">
                {t("voiceError")}
              </p>
            )}
            <form
              onSubmit={(event) => {
                event.preventDefault();
                if (
                  !history.ready ||
                  conflict ||
                  !draft.trim() ||
                  busy ||
                  voice.status === "connecting"
                )
                  return;
                if (voice.status === "listening") {
                  if (!voice.sendText(draft.trim())) return;
                } else {
                  const message = {
                    id: crypto.randomUUID(),
                    role: "user" as const,
                    text: draft.trim(),
                  };
                  history.journalTurns([...savedTurns, message].slice(-100));
                  void sendMessage({
                    id: message.id,
                    role: message.role,
                    parts: [{ type: "text", text: message.text }],
                  });
                }
                setDraft("");
              }}
              className="flex flex-col gap-3"
            >
              <Textarea
                aria-label={t("message")}
                placeholder={t("placeholder")}
                value={draft}
                disabled={!history.ready || conflict}
                maxLength={6000}
                onChange={(event) => setDraft(event.target.value)}
                rows={2}
              />
              <div className="flex items-center justify-between gap-2">
                <Button
                  type="button"
                  variant="default"
                  size="sm"
                  aria-pressed={voice.status !== "off"}
                  leftSection={
                    voice.status === "off" ? (
                      <Mic aria-hidden="true" size={16} />
                    ) : (
                      <MicOff aria-hidden="true" size={16} />
                    )
                  }
                  disabled={textBusy || !history.ready || conflict}
                  onClick={() => {
                    if (voice.status === "off")
                      void voice.start(
                        messages.flatMap((message) =>
                          message.role === "system"
                            ? []
                            : [
                                {
                                  id: message.id,
                                  role: message.role,
                                  text: message.parts
                                    .filter((part) => part.type === "text")
                                    .map((part) => part.text)
                                    .join("\n"),
                                },
                              ],
                        ),
                      );
                    else voice.stop();
                  }}
                >
                  {voice.status === "connecting"
                    ? t("connecting")
                    : voice.status === "listening"
                      ? t("listening")
                      : t("voice")}
                </Button>
                {busy ? (
                  <ActionIcon
                    type="button"
                    variant="default"
                    size="lg"
                    aria-label={t("stop")}
                    onClick={() => {
                      void stop();
                      voice.interrupt();
                    }}
                  >
                    <Square aria-hidden="true" size={18} />
                  </ActionIcon>
                ) : (
                  <ActionIcon
                    type="submit"
                    size="lg"
                    aria-label={t("send")}
                    disabled={
                      !history.ready ||
                      conflict ||
                      !draft.trim() ||
                      voice.status === "connecting"
                    }
                  >
                    <ArrowUp aria-hidden="true" size={18} />
                  </ActionIcon>
                )}
              </div>
            </form>
          </footer>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
