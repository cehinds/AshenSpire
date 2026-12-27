---
name: generate-image
description: >-
  Generate or edit images with OpenAI for artwork, character sprite sheets,
  textures, icons, and mockups. Requires a locally configured OpenAI API key.
argument-hint: "[description of the image to generate]"
metadata:
  provider: openai
---

# Generate Image

Project-local OpenAI setup based on the workflow described by
[GitHub Awesome Copilot's Generate Image skill](https://github.com/github/awesome-copilot/blob/main/skills/generate-image/SKILL.md).
This skill provides instructions for calling an API; it does not enable a
built-in image tool, Astra image generation, or Copilot-billed image generation.
OpenAI API usage is billed separately.

## Credentials

1. Check whether `SKILL_IMAGE_GEN_OPENAI_KEY` is configured in the process
   environment, without displaying its value.
2. If absent, use `OPENAI_API_KEY` if it is already configured.
3. If neither exists, stop and explain that image generation is blocked.
   Direct the user to https://platform.openai.com/api-keys and have them
   configure the key locally through their environment or secret manager.
   Do not ask them to paste credentials into chat.
4. Never write keys to this repository, generated files, prompts, logs, or
   command arguments. Read them from the environment at request time.
5. Do not create an account, purchase credits, or change billing.

## Generation workflow

- Inspect the project's current artwork and export pipeline before generating.
- Confirm the requested image content, transparency, dimensions, and output
  location. Use existing character art as references for consistency when
  authorized. Do not send private project files to an external provider
  without authorization, and obey applicable data-sharing restrictions.
- Use OpenAI's image API for actual image creation or editing. Do not present
  pasted overlays, renamed existing frames, or aliased weapons as newly
  painted character sprite sheets.
- Read the current API documentation before making requests:
  https://platform.openai.com/docs/guides/image-generation
- Use an image model available to the configured account. The upstream skill
  names `gpt-image-2`; verify current support rather than silently substituting
  another provider or model if a request is rejected.
- Surface authentication, billing, model-access, safety, and request errors.
  Do not claim success or silently fall back to placeholder images.

## API outline

For text-to-image generation, use
`POST https://api.openai.com/v1/images/generations` with JSON containing
`model`, `prompt`, `n`, and supported size/quality/background options.
For reference-image work, use the documented image-edit endpoint and upload
format instead of pretending a local file path in a text prompt is an image.

Set the `Authorization` header to `Bearer ` followed by the key read from the
environment. Never print the header. Decode returned base64 image data into
the selected output file; validate the response before accessing it.
Keep original generated images as source artwork and record prompts, model,
reference paths, and export provenance without credentials.

## AshenSpire sprite-sheet requirements

- Follow the painted sword-and-shield, greatsword, and dagger outfit packs.
- Author the character with the actual requested weapon throughout the poses.
  Bow sheets need anatomically plausible gripping, drawing, aiming, release,
  and recovery; no dagger alias or bow pasted over unarmed punches.
- Preserve class/outfit identity, transparent backgrounds, consistent scale,
  and common foot anchors. Keep labels and effects out of runtime frames.
- Reuse the repository's atlas extraction, WebP export, mobile-art policy,
  and equipment-animation binding conventions.
- Visually inspect the sheets and exported poses before wiring them into
  runtime. Verify alpha, clipping, frame coverage, and selector behavior.
- A ready-pose preview is not a completed animation set. State any incomplete
  appearances or poses plainly.
