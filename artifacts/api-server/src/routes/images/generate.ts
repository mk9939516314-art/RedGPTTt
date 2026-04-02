import { Router } from "express";
import OpenAI from "openai";

const router = Router();

const openai = new OpenAI({
  apiKey: process.env.AI_INTEGRATIONS_OPENAI_API_KEY,
  baseURL: process.env.AI_INTEGRATIONS_OPENAI_BASE_URL,
});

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

router.post("/", async (req, res) => {
  const { prompt, style = "photorealistic", size = "1024x1024" } = req.body;

  if (!prompt || typeof prompt !== "string") {
    return res.status(400).json({ error: "Prompt is required" });
  }

  const styleModifier = STYLE_PROMPTS[style] || STYLE_PROMPTS.photorealistic;
  const enhancedPrompt = `${prompt.trim()}, ${styleModifier}`;

  const validSizes = ["1024x1024", "1792x1024", "1024x1792"];
  const imageSize = validSizes.includes(size) ? size : "1024x1024";

  try {
    const response = await openai.images.generate({
      model: "dall-e-3",
      prompt: enhancedPrompt,
      n: 1,
      size: imageSize as "1024x1024" | "1792x1024" | "1024x1792",
      quality: "standard",
      response_format: "url",
    });

    const imageUrl = response.data[0]?.url;
    if (!imageUrl) {
      return res.status(500).json({ error: "No image URL returned" });
    }

    res.json({
      url: imageUrl,
      revisedPrompt: response.data[0]?.revised_prompt || enhancedPrompt,
    });
  } catch (error: any) {
    console.error("Image generation error:", error?.message || error);
    res.status(500).json({ error: error?.message || "Failed to generate image" });
  }
});

export default router;
