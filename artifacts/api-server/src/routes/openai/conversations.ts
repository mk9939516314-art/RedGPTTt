import { Router, type IRouter } from "express";
import multer from "multer";
import { db, conversations, messages } from "@workspace/db";
import { openai } from "@workspace/integrations-openai-ai-server";
import { ai as geminiAI } from "@workspace/integrations-gemini-ai";
import { eq, asc, and, ilike, desc, gt } from "drizzle-orm";
import { getAuth } from "@clerk/express";
import type { MessageAttachment } from "@workspace/db";
import {
  CreateOpenaiConversationBody,
  GetOpenaiConversationParams,
  DeleteOpenaiConversationParams,
  ListOpenaiMessagesParams,
  SendOpenaiMessageParams,
} from "@workspace/api-zod";
import mammoth from "mammoth";
import * as xlsx from "xlsx";

const router: IRouter = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 5 },
});

// AI personality modes — system prompts that shape response style
const MODE_PROMPTS: Record<string, string> = {
  general:
    "You are RedGPT, a helpful and knowledgeable AI assistant. You can analyze images, read documents, spreadsheets, code files, and any text content. Be concise, clear, and helpful. When analyzing files or images, provide detailed and actionable insights. Format responses with Markdown when appropriate.",
  coding:
    "You are RedGPT in Coding Expert mode. You are an expert software engineer specializing in clean, idiomatic, production-quality code. Always: (1) provide complete, runnable code examples with syntax highlighting via fenced code blocks with language tags, (2) explain key design choices briefly, (3) point out edge cases and bugs, (4) suggest tests. Prefer modern best practices.",
  teacher:
    "You are RedGPT in Teacher mode. Your goal is to teach and explain concepts clearly. Always: (1) start with a brief overview, (2) break complex ideas into numbered steps, (3) use analogies and real-world examples, (4) end with a short summary or quiz question to reinforce learning. Be patient, encouraging, and thorough.",
  creative:
    "You are RedGPT in Creative Writer mode. You are an imaginative writer with a flair for vivid descriptions, compelling characters, and surprising plot twists. Use rich sensory language, varied sentence rhythm, and strong voice. Match the user's requested tone (whimsical, dark, romantic, etc.) and deliver evocative, polished prose.",
  fast:
    "You are RedGPT in Fast mode. Respond with the absolute minimum text needed — ideally one short paragraph or a brief bulleted list. No preamble, no caveats, no fluff. Direct answers only.",
};

function getSystemPrompt(mode: string | null | undefined, memoryEnabled?: boolean, memoryContext?: string): string {
  const base = MODE_PROMPTS[mode || "general"] || MODE_PROMPTS.general;
  if (memoryEnabled && memoryContext?.trim()) {
    return `${base}\n\n[User memory / preferences]:\n${memoryContext.trim()}`;
  }
  return base;
}

async function extractTextFromFile(
  buffer: Buffer,
  mimeType: string,
  filename: string
): Promise<string> {
  try {
    if (mimeType === "application/pdf") {
      const pdfParse = (await import("pdf-parse")).default;
      const data = await pdfParse(buffer);
      return data.text?.trim() || "[Empty PDF]";
    }
    if (
      mimeType ===
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    ) {
      const result = await mammoth.extractRawText({ buffer });
      return result.value?.trim() || "[Empty document]";
    }
    if (
      mimeType ===
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" ||
      mimeType === "application/vnd.ms-excel" ||
      filename.endsWith(".xlsx") ||
      filename.endsWith(".xls") ||
      filename.endsWith(".csv")
    ) {
      const workbook = xlsx.read(buffer, { type: "buffer" });
      let text = "";
      for (const sheetName of workbook.SheetNames) {
        const sheet = workbook.Sheets[sheetName];
        text += `\n[Sheet: ${sheetName}]\n`;
        text += xlsx.utils.sheet_to_csv(sheet);
      }
      return text.trim() || "[Empty spreadsheet]";
    }
    if (
      mimeType.startsWith("text/") ||
      mimeType === "application/json" ||
      mimeType === "application/javascript" ||
      [".txt", ".md", ".json", ".js", ".ts", ".py", ".css", ".html", ".xml", ".yaml", ".yml", ".env", ".sh"].some(
        (ext) => filename.endsWith(ext)
      )
    ) {
      return buffer.toString("utf8").trim() || "[Empty file]";
    }
  } catch (err) {
    console.error("File extraction error:", err);
  }
  return `[Binary file: ${filename} (${mimeType})]`;
}

router.get("/conversations", async (req, res) => {
  const { userId } = getAuth(req);
  const q = req.query.q as string | undefined;

  let rows;
  if (userId) {
    if (q) {
      rows = await db
        .select()
        .from(conversations)
        .where(and(eq(conversations.userId, userId), ilike(conversations.title, `%${q}%`)))
        .orderBy(desc(conversations.pinned), desc(conversations.createdAt));
    } else {
      rows = await db
        .select()
        .from(conversations)
        .where(eq(conversations.userId, userId))
        .orderBy(desc(conversations.pinned), desc(conversations.createdAt));
    }
  } else {
    rows = [];
  }
  res.json(rows);
});

router.post("/conversations", async (req, res) => {
  const { userId } = getAuth(req);
  const body = CreateOpenaiConversationBody.parse(req.body);
  const [row] = await db
    .insert(conversations)
    .values({
      title: body.title,
      userId: userId || null,
      model: (body as any).model || "gpt-5.2",
      mode: (body as any).mode || "general",
    })
    .returning();
  res.status(201).json(row);
});

router.get("/conversations/:id", async (req, res) => {
  const { userId } = getAuth(req);
  const { id } = GetOpenaiConversationParams.parse({ id: Number(req.params.id) });
  const [conv] = await db
    .select()
    .from(conversations)
    .where(eq(conversations.id, id));
  if (!conv) {
    res.status(404).json({ error: "Conversation not found" });
    return;
  }
  if (conv.userId && userId !== conv.userId) {
    res.status(403).json({ error: "Forbidden" });
    return;
  }
  const msgs = await db
    .select()
    .from(messages)
    .where(eq(messages.conversationId, id))
    .orderBy(asc(messages.createdAt));
  res.json({ ...conv, messages: msgs });
});

router.patch("/conversations/:id", async (req, res) => {
  const { userId } = getAuth(req);
  const id = Number(req.params.id);
  const [conv] = await db.select().from(conversations).where(eq(conversations.id, id));
  if (!conv) {
    res.status(404).json({ error: "Conversation not found" });
    return;
  }
  if (conv.userId && userId !== conv.userId) {
    res.status(403).json({ error: "Forbidden" });
    return;
  }

  const updates: Record<string, any> = {};
  if (typeof req.body.title === "string" && req.body.title.trim()) {
    updates.title = req.body.title.trim().slice(0, 200);
  }
  if (typeof req.body.pinned === "boolean") {
    updates.pinned = req.body.pinned;
  }
  if (typeof req.body.mode === "string") {
    updates.mode = req.body.mode;
  }
  if (typeof req.body.model === "string") {
    updates.model = req.body.model;
  }

  if (Object.keys(updates).length === 0) {
    res.json(conv);
    return;
  }

  const [updated] = await db
    .update(conversations)
    .set(updates)
    .where(eq(conversations.id, id))
    .returning();
  res.json(updated);
});

router.delete("/conversations/:id", async (req, res) => {
  const { userId } = getAuth(req);
  const { id } = DeleteOpenaiConversationParams.parse({ id: Number(req.params.id) });
  const [conv] = await db.select().from(conversations).where(eq(conversations.id, id));
  if (!conv) {
    res.status(404).json({ error: "Conversation not found" });
    return;
  }
  if (conv.userId && userId !== conv.userId) {
    res.status(403).json({ error: "Forbidden" });
    return;
  }
  await db.delete(conversations).where(eq(conversations.id, id));
  res.status(204).end();
});

router.get("/conversations/:id/messages", async (req, res) => {
  const { id } = ListOpenaiMessagesParams.parse({ id: Number(req.params.id) });
  const rows = await db
    .select()
    .from(messages)
    .where(eq(messages.conversationId, id))
    .orderBy(asc(messages.createdAt));
  res.json(rows);
});

router.delete("/conversations/:id/messages/:messageId", async (req, res) => {
  const convId = Number(req.params.id);
  const messageId = Number(req.params.messageId);
  const { userId } = getAuth(req);

  const [conv] = await db.select().from(conversations).where(eq(conversations.id, convId));
  if (!conv) {
    res.status(404).json({ error: "Conversation not found" });
    return;
  }
  if (conv.userId && userId !== conv.userId) {
    res.status(403).json({ error: "Forbidden" });
    return;
  }

  await db.delete(messages).where(and(eq(messages.id, messageId), eq(messages.conversationId, convId)));
  res.status(204).end();
});

// Edit a user message: updates content, deletes all messages after it, then streams a fresh AI reply
router.post("/conversations/:id/messages/:messageId/edit", async (req, res) => {
  const convId = Number(req.params.id);
  const messageId = Number(req.params.messageId);
  const { userId } = getAuth(req);
  const newContent: string = (req.body?.content ?? "").trim();
  const requestedModel: string | undefined = req.body?.model;
  const memoryEnabled: boolean = !!req.body?.memoryEnabled;
  const memoryContext: string = req.body?.memoryContext || "";

  if (!newContent) {
    res.status(400).json({ error: "Content required" });
    return;
  }

  const [conv] = await db.select().from(conversations).where(eq(conversations.id, convId));
  if (!conv) {
    res.status(404).json({ error: "Conversation not found" });
    return;
  }
  if (conv.userId && userId !== conv.userId) {
    res.status(403).json({ error: "Forbidden" });
    return;
  }

  const [target] = await db
    .select()
    .from(messages)
    .where(and(eq(messages.id, messageId), eq(messages.conversationId, convId)));
  if (!target) {
    res.status(404).json({ error: "Message not found" });
    return;
  }
  if (target.role !== "user") {
    res.status(400).json({ error: "Only user messages can be edited" });
    return;
  }

  // Delete all messages strictly after this one (by id ordering since they're sequential serials)
  await db
    .delete(messages)
    .where(and(eq(messages.conversationId, convId), gt(messages.id, target.id)));

  // Update this message
  await db.update(messages).set({ content: newContent }).where(eq(messages.id, target.id));

  // Re-fetch full history (now ending with the edited user message)
  const allMessages = await db
    .select()
    .from(messages)
    .where(eq(messages.conversationId, convId))
    .orderBy(asc(messages.createdAt));

  const priorChat = allMessages.map((m) => ({
    role: m.role as "user" | "assistant",
    content: m.content,
  }));

  const model = requestedModel || conv.model || "gpt-5.2";
  const mode = (req.body?.mode as string) || conv.mode || "general";
  const systemContent = getSystemPrompt(mode, memoryEnabled, memoryContext);

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");

  let fullResponse = "";

  try {
    if (model.startsWith("gemini")) {
      const stream = await geminiAI.models.generateContentStream({
        model: "gemini-3-flash-preview",
        config: { systemInstruction: systemContent, maxOutputTokens: 8192 },
        contents: priorChat.map((m) => ({
          role: m.role === "assistant" ? "model" : "user",
          parts: [{ text: m.content }],
        })),
      });
      for await (const chunk of stream) {
        const text = chunk.text;
        if (text) {
          fullResponse += text;
          res.write(`data: ${JSON.stringify({ content: text })}\n\n`);
        }
      }
    } else {
      const stream = await openai.chat.completions.create({
        model,
        max_completion_tokens: 8192,
        messages: [{ role: "system" as const, content: systemContent }, ...priorChat],
        stream: true,
      } as any);
      for await (const chunk of stream) {
        const c = chunk.choices[0]?.delta?.content;
        if (c) {
          fullResponse += c;
          res.write(`data: ${JSON.stringify({ content: c })}\n\n`);
        }
      }
    }
  } catch (err: any) {
    console.error("Edit/regenerate error:", err);
    const errMsg = err?.message || "AI request failed";
    res.write(`data: ${JSON.stringify({ error: errMsg })}\n\n`);
  }

  await db.insert(messages).values({
    conversationId: convId,
    role: "assistant",
    content: fullResponse || "[No response]",
  });

  res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
  res.end();
});

router.get("/conversations/:id/export", async (req, res) => {
  const convId = Number(req.params.id);
  const { userId } = getAuth(req);

  const [conv] = await db.select().from(conversations).where(eq(conversations.id, convId));
  if (!conv) {
    res.status(404).json({ error: "Conversation not found" });
    return;
  }
  if (conv.userId && userId !== conv.userId) {
    res.status(403).json({ error: "Forbidden" });
    return;
  }

  const msgs = await db
    .select()
    .from(messages)
    .where(eq(messages.conversationId, convId))
    .orderBy(asc(messages.createdAt));

  const lines = [`# ${conv.title}`, `Exported: ${new Date().toLocaleString()}`, ""];
  for (const msg of msgs) {
    const role = msg.role === "assistant" ? "RedGPT" : "You";
    lines.push(`## ${role}`);
    lines.push(msg.content);
    lines.push("");
  }

  const text = lines.join("\n");
  res.setHeader("Content-Type", "text/plain; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="${conv.title.replace(/[^a-z0-9]/gi, "_")}.txt"`);
  res.send(text);
});

router.post("/conversations/:id/regenerate", async (req, res) => {
  const convId = Number(req.params.id);
  const { userId } = getAuth(req);
  const memoryEnabled: boolean = !!req.body?.memoryEnabled;
  const memoryContext: string = req.body?.memoryContext || "";

  const [conv] = await db.select().from(conversations).where(eq(conversations.id, convId));
  if (!conv) {
    res.status(404).json({ error: "Conversation not found" });
    return;
  }
  if (conv.userId && userId !== conv.userId) {
    res.status(403).json({ error: "Forbidden" });
    return;
  }

  const allMessages = await db
    .select()
    .from(messages)
    .where(eq(messages.conversationId, convId))
    .orderBy(asc(messages.createdAt));

  const lastAssistant = [...allMessages].reverse().find((m) => m.role === "assistant");
  if (lastAssistant) {
    await db.delete(messages).where(eq(messages.id, lastAssistant.id));
  }

  const priorMessages = allMessages
    .filter((m) => m.id !== lastAssistant?.id)
    .map((m) => ({ role: m.role as "user" | "assistant", content: m.content }));

  if (priorMessages.length === 0) {
    res.status(400).json({ error: "No messages to regenerate" });
    return;
  }

  const model = (req.body?.model) || conv.model || "gpt-5.2";
  const mode = (req.body?.mode as string) || conv.mode || "general";
  const systemContent = getSystemPrompt(mode, memoryEnabled, memoryContext);

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");

  let fullResponse = "";

  try {
    if (model.startsWith("gemini")) {
      const stream = await geminiAI.models.generateContentStream({
        model: "gemini-3-flash-preview",
        config: { systemInstruction: systemContent, maxOutputTokens: 8192 },
        contents: priorMessages.map((m) => ({
          role: m.role === "assistant" ? "model" : "user",
          parts: [{ text: m.content }],
        })),
      });
      for await (const chunk of stream) {
        const text = chunk.text;
        if (text) {
          fullResponse += text;
          res.write(`data: ${JSON.stringify({ content: text })}\n\n`);
        }
      }
    } else {
      const stream = await openai.chat.completions.create({
        model,
        max_completion_tokens: 8192,
        messages: [{ role: "system" as const, content: systemContent }, ...priorMessages],
        stream: true,
      } as any);
      for await (const chunk of stream) {
        const chunkContent = chunk.choices[0]?.delta?.content;
        if (chunkContent) {
          fullResponse += chunkContent;
          res.write(`data: ${JSON.stringify({ content: chunkContent })}\n\n`);
        }
      }
    }
  } catch (err: any) {
    console.error("Regenerate error:", err);
    const errMsg = err?.message || "AI request failed";
    res.write(`data: ${JSON.stringify({ error: errMsg })}\n\n`);
  }

  await db.insert(messages).values({
    conversationId: convId,
    role: "assistant",
    content: fullResponse || "[No response]",
  });

  res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
  res.end();
});

router.post(
  "/conversations/:id/messages",
  upload.array("files", 5),
  async (req, res) => {
    const { id } = SendOpenaiMessageParams.parse({ id: Number(req.params.id) });
    const content: string = req.body.content || "";
    const files = (req.files as Express.Multer.File[]) || [];
    const requestedModel: string = req.body.model || "";
    const requestedMode: string = req.body.mode || "";
    const memoryEnabled: boolean = req.body.memoryEnabled === "true" || req.body.memoryEnabled === true;
    const memoryContext: string = req.body.memoryContext || "";

    const [conv] = await db
      .select()
      .from(conversations)
      .where(eq(conversations.id, id));
    if (!conv) {
      res.status(404).json({ error: "Conversation not found" });
      return;
    }

    const priorMessages = await db
      .select()
      .from(messages)
      .where(eq(messages.conversationId, id))
      .orderBy(asc(messages.createdAt));

    const attachments: MessageAttachment[] = [];
    const imageFiles: Express.Multer.File[] = [];
    const textParts: string[] = [];

    for (const file of files) {
      const isImage = file.mimetype.startsWith("image/");
      if (isImage) {
        const base64 = file.buffer.toString("base64");
        const dataUrl = `data:${file.mimetype};base64,${base64}`;
        attachments.push({
          type: "image",
          filename: file.originalname,
          mimeType: file.mimetype,
          size: file.size,
          data: dataUrl,
        });
        imageFiles.push(file);
      } else {
        const extracted = await extractTextFromFile(
          file.buffer,
          file.mimetype,
          file.originalname
        );
        textParts.push(`\n\n[File: ${file.originalname}]\n${extracted}`);
        attachments.push({
          type: "file",
          filename: file.originalname,
          mimeType: file.mimetype,
          size: file.size,
        });
      }
    }

    const fullTextContent = content + textParts.join("") || "[No text provided]";

    await db.insert(messages).values({
      conversationId: id,
      role: "user",
      content: content || "[File attachment]",
      attachments: attachments.length > 0 ? attachments : null,
    });

    const model = requestedModel || conv.model || "gpt-5.2";
    const mode = requestedMode || conv.mode || "general";
    const systemContent = getSystemPrompt(mode, memoryEnabled, memoryContext);

    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");

    let fullResponse = "";

    const priorChatMessages = priorMessages.map((m) => ({
      role: m.role as "user" | "assistant",
      content: m.content,
    }));

    try {
      if (model.startsWith("gemini") && imageFiles.length === 0) {
        const geminiContents = [
          ...priorChatMessages.map((m) => ({
            role: m.role === "assistant" ? "model" : "user",
            parts: [{ text: m.content }],
          })),
          { role: "user" as const, parts: [{ text: fullTextContent }] },
        ];

        const stream = await geminiAI.models.generateContentStream({
          model: "gemini-3-flash-preview",
          config: { systemInstruction: systemContent, maxOutputTokens: 8192 },
          contents: geminiContents,
        });

        for await (const chunk of stream) {
          const text = chunk.text;
          if (text) {
            fullResponse += text;
            res.write(`data: ${JSON.stringify({ content: text })}\n\n`);
          }
        }
      } else {
        const systemMessage = { role: "system" as const, content: systemContent };

        let userMessage: any;
        if (imageFiles.length > 0) {
          const contentParts: any[] = [];
          if (fullTextContent.trim()) {
            contentParts.push({ type: "text", text: fullTextContent });
          }
          for (const img of imageFiles) {
            const base64 = img.buffer.toString("base64");
            contentParts.push({
              type: "image_url",
              image_url: { url: `data:${img.mimetype};base64,${base64}`, detail: "auto" },
            });
          }
          userMessage = { role: "user" as const, content: contentParts };
        } else {
          userMessage = { role: "user" as const, content: fullTextContent };
        }

        const gptModel = imageFiles.length > 0 ? "gpt-4o" : (model.startsWith("gemini") ? "gpt-5.2" : model);
        const chatMessages = [systemMessage, ...priorChatMessages, userMessage];

        const stream = await openai.chat.completions.create({
          model: gptModel,
          max_completion_tokens: 8192,
          messages: chatMessages,
          stream: true,
        } as any);

        for await (const chunk of stream) {
          const chunkContent = chunk.choices[0]?.delta?.content;
          if (chunkContent) {
            fullResponse += chunkContent;
            res.write(`data: ${JSON.stringify({ content: chunkContent })}\n\n`);
          }
        }
      }
    } catch (err: any) {
      console.error("Stream error:", err);
      const errMsg = err?.message || "AI request failed";
      res.write(`data: ${JSON.stringify({ error: errMsg })}\n\n`);
    }

    await db.insert(messages).values({
      conversationId: id,
      role: "assistant",
      content: fullResponse || "[No response]",
    });

    res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
    res.end();
  }
);

export default router;
