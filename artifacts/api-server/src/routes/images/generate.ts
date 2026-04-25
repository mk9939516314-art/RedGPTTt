import { Router, type IRouter } from "express";
import OpenAI from "openai";

const router: IRouter = Router();

// Lazy-initialise the OpenAI client so a missing API key doesn't crash boot.
let _openai: OpenAI | null = null;
function getOpenAI(): OpenAI | null {
  if (_openai) return _openai;
  const apiKey = process.env.AI_INTEGRATIONS_OPENAI_API_KEY;
  if (!apiKey) return null;
  _openai = new OpenAI({
    apiKey,
    baseURL: process.env.AI_INTEGRATIONS_OPENAI_BASE_URL,
    timeout: 60_000,
    maxRetries: 1,
  });
  return _openai;
}

const STYLE_PROMPTS: Record<string, string> = {
  photorealistic: "photorealistic, ultra-detailed, 8K resolution, professional photography, sharp focus",
  "digital-art": "digital art, vibrant colors, concept art, trending on artstation, detailed illustration",
  anime: "anime style, manga illustration, detailed anime art, Studio Ghibli inspired, beautiful",
  "oil-painting": "oil painting, impressionist style, textured brushstrokes, museum quality, fine art",
  watercolor: "watercolor painting, soft colors, artistic, flowing paint, beautiful watercolor illustration",
  "3d-render": "3D render, CGI, octane render, cinema 4D, hyper realistic, studio lighting, 8K",
  sketch: "pencil sketch, detailed line art, cross-hatching, professional illustration, clean lines",
  "pixel-art": "pixel art, 16-bit, retro game style, detailed pixel art, vibrant colors",
};

const VALID_SIZES = new Set(["1024x1024", "1792x1024", "1024x1792"]);

router.post("/", async (req, res) => {
  try {
    const { prompt, style = "photorealistic", size = "1024x1024" } = req.body ?? {};

    // -------- Validation --------
    if (typeof prompt !== "string" || !prompt.trim()) {
      res.status(400).json({ error: "Prompt is required." });
      return;
    }
    if (prompt.length > 4000) {
      res.status(400).json({ error: "Prompt is too long (max 4000 characters)." });
      return;
    }

    const openai = getOpenAI();
    if (!openai) {
      res.status(503).json({
        error:
          "Image generation isn't configured on this server. The administrator needs to set AI_INTEGRATIONS_OPENAI_API_KEY.",
      });
      return;
    }

    const styleModifier = STYLE_PROMPTS[style] || STYLE_PROMPTS.photorealistic;
    const enhancedPrompt = `${prompt.trim()}, ${styleModifier}`;
    const imageSize = (VALID_SIZES.has(size) ? size : "1024x1024") as
      | "1024x1024"
      | "1792x1024"
      | "1024x1792";

    const response = await openai.images.generate({
      model: "dall-e-3",
      prompt: enhancedPrompt,
      n: 1,
      size: imageSize,
      quality: "standard",
      response_format: "url",
    });

    const first = response.data?.[0];
    const imageUrl = first?.url;
    if (!imageUrl) {
      res.status(502).json({ error: "Image provider returned no image URL." });
      return;
    }

    res.json({
      url: imageUrl,
      revisedPrompt: first?.revised_prompt || enhancedPrompt,
    });
  } catch (error: any) {
    console.error("Image generation error:", error?.message || error);

    // Surface a friendly status code based on the OpenAI error type when we can.
    const status =
      error?.status && Number.isInteger(error.status) ? error.status : 500;
    const message =
      typeof error?.message === "string" && error.message
        ? error.message
        : "Failed to generate image. Please try again.";

    res.status(status >= 400 && status < 600 ? status : 500).json({
      error: message,
    });
  }
});

export default router;
