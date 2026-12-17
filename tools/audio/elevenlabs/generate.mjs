#!/usr/bin/env node
// Offline asset production only; never imported by the game runtime.
import { execFileSync } from 'node:child_process';
import { mkdir, lstat, writeFile } from 'node:fs/promises';
import { dirname, extname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';

const apiBase = 'https://api.elevenlabs.io';
const audioFormat = 'mp3_44100_128';

const usage = `Usage:
  node tools/audio/elevenlabs/generate.mjs voices [--search TERM] [--page-size 50] [--page-token TOKEN]
  node tools/audio/elevenlabs/generate.mjs design --description DESCRIPTION --out-dir NEW_DIRECTORY [--text TEXT] [--model eleven_ttv_v3]
  node tools/audio/elevenlabs/generate.mjs save-voice --name NAME --description DESCRIPTION --generated-voice-id ID --confirm
  node tools/audio/elevenlabs/generate.mjs tts --voice-id ID --text TEXT --out FILE.mp3 [--model eleven_multilingual_v2]
  node tools/audio/elevenlabs/generate.mjs sfx --text PROMPT --out FILE.mp3 [--model eleven_text_to_sound_v3] [--duration SECONDS] [--prompt-influence 0.3] [--loop]

Authentication: ELEVENLABS_API_KEY injected into this process, or the macOS
Keychain item faultline.elevenlabs (account elevenlabs). Never pass a key as an argument.
Generating speech or sounds consumes ElevenLabs credits. Existing output files are not overwritten.`;

class ToolError extends Error {}

function optionsFor(command, args) {
  const string = { type: 'string' };
  const specs = {
    voices: { search: string, 'page-size': string, 'page-token': string },
    design: { description: string, 'out-dir': string, text: string, model: string },
    'save-voice': { name: string, description: string, 'generated-voice-id': string, confirm: { type: 'boolean' } },
    tts: { 'voice-id': string, text: string, out: string, model: string },
    sfx: { text: string, out: string, model: string, duration: string, 'prompt-influence': string, loop: { type: 'boolean' } },
  };
  if (!Object.hasOwn(specs, command)) throw new ToolError('Unknown command. Use --help.');
  try {
    return parseArgs({ args, options: specs[command], strict: true, allowPositionals: false }).values;
  } catch {
    // Never echo arguments, which might include a mistakenly supplied credential.
    throw new ToolError('Invalid command arguments. Use --help.');
  }
}

function required(value, label) {
  if (typeof value !== 'string' || !value.trim()) throw new ToolError(`Missing required --${label}.`);
  return value;
}

function boundedNumber(value, label, min, max, integer = false) {
  const n = value?.trim() ? Number(value) : NaN;
  if (!Number.isFinite(n) || n < min || n > max || (integer && !Number.isInteger(n))) {
    throw new ToolError(`--${label} must be ${integer ? 'an integer' : 'a number'} from ${min} to ${max}.`);
  }
  return n;
}

function boundedText(value, label, min, max) {
  const text = required(value, label);
  const length = [...text].length;
  if (length < min || length > max) throw new ToolError(`--${label} must contain ${min}–${max} characters.`);
  return text;
}

function getApiKey() {
  const injected = process.env.ELEVENLABS_API_KEY?.trim();
  if (injected) return injected;
  if (process.platform !== 'darwin') {
    throw new ToolError('ELEVENLABS_API_KEY is not injected; the Keychain fallback requires macOS.');
  }

  try {
    // Capture the key only in the running process, not in CLI output, files, or arguments.
    const key = execFileSync('/usr/bin/security', [
      'find-generic-password', '-s', 'faultline.elevenlabs', '-a', 'elevenlabs', '-w',
    ], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 120_000, maxBuffer: 8192 }).trim();
    if (key) return key;
  } catch {
    // Do not expose subprocess errors or captured output.
  }
  throw new ToolError('ElevenLabs credential unavailable. Check the macOS Keychain entry or process injection; see README.md.');
}

function apiError(status) {
  const hint = {
    401: 'Credential rejected or expired.',
    403: 'Check API key scopes, account permissions and plan.',
    404: 'Check the requested voice or endpoint.',
    422: 'Check the selected model and generation parameters.',
    429: 'Rate or usage limit reached; retry later if appropriate.',
  }[status] ?? 'Request failed; check the ElevenLabs console or service status.';
  return new ToolError(`ElevenLabs HTTP ${status}. ${hint}`);
}

async function request(path, { body, audio = false, long = false } = {}) {
  const key = getApiKey();
  let response;
  try {
    response = await fetch(`${apiBase}${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: {
        'xi-api-key': key,
        accept: audio ? 'audio/mpeg' : 'application/json',
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      redirect: 'error',
      signal: AbortSignal.timeout(audio || long ? 180_000 : 45_000),
    });
  } catch {
    // Do not expose fetch internals, request headers, or input text.
    throw new ToolError('Unable to reach ElevenLabs (network, TLS, credential format, or request timeout). No automatic retry.');
  }
  if (!response.ok) {
    await response.body?.cancel().catch(() => {});
    throw apiError(response.status);
  }
  return response;
}

async function voices(options) {
  const query = new URLSearchParams({
    page_size: String(options['page-size'] === undefined ? 50 : boundedNumber(options['page-size'], 'page-size', 1, 100, true)),
    include_total_count: 'false',
  });
  if (options.search) query.set('search', options.search);
  if (options['page-token']) query.set('next_page_token', options['page-token']);
  const response = await request(`/v2/voices?${query}`);
  let data;
  try { data = await response.json(); } catch { throw new ToolError('Unable to read ElevenLabs voices response.'); }
  if (!Array.isArray(data?.voices)) throw new ToolError('Unexpected ElevenLabs voices response.');
  // Only return metadata used to select a voice, not the raw account response.
  console.log(JSON.stringify({
    voices: data.voices.map(({ voice_id, name, category }) => ({ voice_id, name, category })),
    has_more: data.has_more,
    next_page_token: data.next_page_token,
  }, null, 2));
}

async function design(options) {
  const description = boundedText(options.description, 'description', 20, 1000);
  const model = options.model ?? 'eleven_ttv_v3';
  const text = options.text === undefined ? undefined : boundedText(options.text, 'text', 100, 1000);
  const body = {
    voice_description: description,
    model_id: model,
    ...(text === undefined ? { auto_generate_text: true } : { text }),
  };
  const output = resolve(required(options['out-dir'], 'out-dir'));
  try {
    await mkdir(dirname(output), { recursive: true });
    await mkdir(output); // Require a new directory; never overwrite earlier auditions.
  } catch {
    throw new ToolError('Voice design requires a new output directory. Check its path and permissions.');
  }

  const response = await request(`/v1/text-to-voice/design?output_format=${audioFormat}`, { body, long: true });
  let data;
  try { data = await response.json(); } catch { throw new ToolError('Unable to read ElevenLabs voice design response.'); }
  if (!Array.isArray(data?.previews) || data.previews.length === 0) throw new ToolError('ElevenLabs returned no voice previews.');

  const files = data.previews.map((preview, index) => {
    if (typeof preview?.generated_voice_id !== 'string' || !preview.generated_voice_id || typeof preview.audio_base_64 !== 'string') {
      throw new ToolError('Unexpected ElevenLabs voice preview response.');
    }
    const bytes = Buffer.from(preview.audio_base_64, 'base64');
    if (!bytes.byteLength) throw new ToolError('ElevenLabs returned an empty voice preview.');
    return {
      bytes,
      metadata: {
        file: `preview-${String(index + 1).padStart(2, '0')}.mp3`,
        generated_voice_id: preview.generated_voice_id,
        duration_secs: Number.isFinite(preview.duration_secs) ? preview.duration_secs : null,
        language: typeof preview.language === 'string' ? preview.language : null,
      },
    };
  });

  try {
    for (const { bytes, metadata } of files) await writeFile(join(output, metadata.file), bytes, { flag: 'wx' });
    await writeFile(join(output, 'previews.json'), `${JSON.stringify({ model_id: model, previews: files.map(file => file.metadata) }, null, 2)}\n`, { flag: 'wx' });
  } catch {
    throw new ToolError('Previews were generated but could not all be saved. Inspect the output directory before retrying.');
  }
  console.log(`Saved ${files.length} voice previews and previews.json: ${output}`);
}

async function saveVoice(options) {
  if (!options.confirm) throw new ToolError('Saving a selected preview creates an account voice. Explicit --confirm is required.');
  const body = {
    voice_name: required(options.name, 'name'),
    voice_description: boundedText(options.description, 'description', 20, 1000),
    generated_voice_id: required(options['generated-voice-id'], 'generated-voice-id'),
  };
  const response = await request('/v1/text-to-voice', { body });
  let data;
  try { data = await response.json(); } catch { throw new ToolError('Unable to read created voice response; inspect your account before retrying.'); }
  if (typeof data?.voice_id !== 'string') throw new ToolError('Unexpected created voice response; inspect your account before retrying.');
  console.log(JSON.stringify({ voice_id: data.voice_id, name: data.name, category: data.category }, null, 2));
}

async function prepareOutput(value) {
  const path = resolve(required(value, 'out'));
  if (extname(path).toLowerCase() !== '.mp3') throw new ToolError('The output filename must end in .mp3.');
  try {
    await lstat(path);
    throw new ToolError('Output already exists; choose a different filename.');
  } catch (error) {
    if (error instanceof ToolError) throw error;
    if (error?.code !== 'ENOENT') throw new ToolError('Unable to inspect the requested output path.');
  }
  try { await mkdir(dirname(path), { recursive: true }); } catch { throw new ToolError('Unable to create output directory.'); }
  return path;
}

async function generate(command, options) {
  const text = required(options.text, 'text');
  const body = { text };
  let endpoint;
  if (command === 'tts') {
    endpoint = `/v1/text-to-speech/${encodeURIComponent(required(options['voice-id'], 'voice-id'))}`;
    body.model_id = options.model ?? 'eleven_multilingual_v2';
  } else {
    endpoint = '/v1/sound-generation';
    body.model_id = options.model ?? 'eleven_text_to_sound_v3';
    body.loop = Boolean(options.loop);
    if (options.duration !== undefined) body.duration_seconds = boundedNumber(options.duration, 'duration', 0.5, 30);
    if (options['prompt-influence'] !== undefined) body.prompt_influence = boundedNumber(options['prompt-influence'], 'prompt-influence', 0, 1);
  }
  const output = await prepareOutput(options.out);
  const response = await request(`${endpoint}?output_format=${audioFormat}`, { body, audio: true });
  const contentType = response.headers.get('content-type') ?? '';
  if (contentType && !contentType.startsWith('audio/') && !contentType.startsWith('application/octet-stream')) {
    await response.body?.cancel().catch(() => {});
    throw new ToolError('ElevenLabs did not return audio.');
  }
  let bytes;
  try { bytes = new Uint8Array(await response.arrayBuffer()); } catch { throw new ToolError('Audio download interrupted. No automatic retry.'); }
  if (!bytes.byteLength) throw new ToolError('ElevenLabs returned an empty audio file.');
  try {
    await writeFile(output, bytes, { flag: 'wx' });
  } catch {
    throw new ToolError('Audio was generated but could not be saved; inspect the requested output path before retrying.');
  }
  console.log(`Saved ${bytes.byteLength} bytes: ${output}`);
}

async function main() {
  const [command, ...args] = process.argv.slice(2);
  if (!command || command === '--help' || command === '-h' || args.includes('--help')) {
    console.log(usage);
    return;
  }
  const options = optionsFor(command, args);
  if (command === 'voices') await voices(options);
  else if (command === 'design') await design(options);
  else if (command === 'save-voice') await saveVoice(options);
  else await generate(command, options);
}

main().catch((error) => {
  console.error(error instanceof ToolError ? error.message : 'Unexpected ElevenLabs tool error.');
  process.exitCode = 1;
});
