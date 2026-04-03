import { Router, type IRouter } from "express";
import multer from "multer";
import { db, conversations, messages } from "@workspace/db";
import { openai } from "@workspace/integrations-openai-ai-server";
import { eq, asc } from "drizzle-orm";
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

router.get("/conversations", async (_req, res) => {
  const rows = await db
    .select()
    .from(conversations)
    .orderBy(asc(conversations.createdAt));
  res.json(rows);
});

router.post("/conversations", async (req, res) => {
  const body = CreateOpenaiConversationBody.parse(req.body);
  const [row] = await db.insert(conversations).values({ title: body.title }).returning();
  res.status(201).json(row);
});

router.get("/conversations/:id", async (req, res) => {
  const { id } = GetOpenaiConversationParams.parse({ id: Number(req.params.id) });
  const [conv] = await db
    .select()
    .from(conversations)
    .where(eq(conversations.id, id));
  if (!conv) {
    res.status(404).json({ error: "Conversation not found" });
    return;
  }
  const msgs = await db
    .select()
    .from(messages)
    .where(eq(messages.conversationId, id))
    .orderBy(asc(messages.createdAt));
  res.json({ ...conv, messages: msgs });
});

router.delete("/conversations/:id", async (req, res) => {
  const { id } = DeleteOpenaiConversationParams.parse({ id: Number(req.params.id) });
  const [deleted] = await db
    .delete(conversations)
    .where(eq(conversations.id, id))
    .returning();
  if (!deleted) {
    res.status(404).json({ error: "Conversation not found" });
    return;
  }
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

router.post(
  "/conversations/:id/messages",
  upload.array("files", 5),
  async (req, res) => {
    const { id } = SendOpenaiMessageParams.parse({ id: Number(req.params.id) });
    const content: string = req.body.content || "";
    const files = (req.files as Express.Multer.File[]) || [];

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
        textParts.push(
          `\n\n[File: ${file.originalname}]\n${extracted}`
        );
        attachments.push({
          type: "file",
          filename: file.originalname,
          mimeType: file.mimetype,
          size: file.size,
        });
      }
    }

    const fullTextContent =
      content + textParts.join("") || "[No text provided]";

    await db.insert(messages).values({
      conversationId: id,
      role: "user",
      content: content || "[File attachment]",
      attachments: attachments.length > 0 ? attachments : null,
    });

    const systemMessage = {
      role: "system" as const,
      content:
        "You are RedGPT, a helpful and knowledgeable AI assistant. You can analyze images, read documents, spreadsheets, code files, and any text content. Be concise, clear, and helpful. When analyzing files or images, provide detailed and actionable insights.",
    };

    const priorChatMessages = priorMessages.map((m) => ({
      role: m.role as "user" | "assistant",
      content: m.content,
    }));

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
          image_url: {
            url: `data:${img.mimetype};base64,${base64}`,
            detail: "auto",
          },
        });
      }
      userMessage = { role: "user" as const, content: contentParts };
    } else {
      userMessage = { role: "user" as const, content: fullTextContent };
    }

    const chatMessages = [systemMessage, ...priorChatMessages, userMessage];
    const model = imageFiles.length > 0 ? "gpt-4o" : "gpt-5.2";

    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");

    let fullResponse = "";

    const stream = await openai.chat.completions.create({
      model,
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

    await db.insert(messages).values({
      conversationId: id,
      role: "assistant",
      content: fullResponse,
    });

    res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
    res.end();
  }
);

export default router;
