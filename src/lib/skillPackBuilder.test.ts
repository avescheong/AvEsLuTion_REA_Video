import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildSkillSlug,
  compileSkillPack,
  CORE_PARAMETERIZED_SCRIPTS,
  evaluateSkillPackPreflight,
  EXPECTED_ENGINE_COUNT,
  sanitizeIpStyleText,
  sha256Hex,
} from './skillPackBuilder';
import {
  buildDemoProject,
  buildRetro25DDemoProject,
  buildRicksClipsDemoProject,
} from './demoData';
import { createZipBytes, parseZipArchive } from './pack';
import { DEFAULT_STORY_CONFIG } from '../types/studio';

function loadDiskEngineTemplates(): Record<string, string> {
  const dir = path.resolve(process.cwd(), 'src/templates/engine_v43');
  const files = fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.py'))
    .sort();
  const map: Record<string, string> = {};
  for (const f of files) {
    map[f] = fs.readFileSync(path.join(dir, f), 'utf8');
  }
  return map;
}

test('engine_v43 disk vault has all 14 Python engines and 5 core scripts accept --style-config', () => {
  const templates = loadDiskEngineTemplates();
  const names = Object.keys(templates);
  assert.equal(names.length, EXPECTED_ENGINE_COUNT);
  for (const core of CORE_PARAMETERIZED_SCRIPTS) {
    assert.ok(templates[core], `Missing core engine ${core}`);
    assert.ok(
      templates[core].includes('--style-config'),
      `${core} must accept --style-config`
    );
  }
});

test('sanitizeIpStyleText scrubs trademarked studios and creator names cleanly', () => {
  const { sanitized, scrubbedTerms } = sanitizeIpStyleText(
    'Zelva Studio meets Pixar and Ricks Clips in a Zack D. Films explainer'
  );
  assert.ok(!/zelva|pixar|ricks?\s+clips|zack\s+d/i.test(sanitized));
  assert.ok(scrubbedTerms.length >= 4);

  const slug = buildSkillSlug(buildRicksClipsDemoProject(), 'Ricks Clips Western!');
  assert.ok(/^[a-z0-9-]+$/.test(slug));
  assert.ok(!/ricks?-clips/i.test(slug));
});

test('compileSkillPack passes all 6 Gemini Preflight checks and produces verifiable SHA-256 ZIP across all 3 demos', async () => {
  const templates = loadDiskEngineTemplates();
  const demos = [
    buildDemoProject(),
    buildRetro25DDemoProject(),
    buildRicksClipsDemoProject(),
  ];

  for (const project of demos) {
    const compiled = await compileSkillPack(project, DEFAULT_STORY_CONFIG, templates);
    assert.equal(
      compiled.allPassed,
      true,
      `Preflight failed for ${project.fileName}: ${JSON.stringify(
        compiled.preflight.filter((c) => !c.passed)
      )}`
    );
    assert.equal(compiled.files.length, 18); // SKILL.md + 2 assets + 14 .py + INTEGRITY_SHA256.txt
    assert.ok(compiled.zipFileName.endsWith('.zip'));
    assert.ok(!compiled.files.some((f) => f.path.endsWith('.sha256') || f.path.endsWith('.pyc')));

    // Verify ZIP round-trip and SHA-256 integrity of every artifact
    const zipBytes = createZipBytes(compiled.entries);
    const extracted = await parseZipArchive(zipBytes);
    assert.equal(Object.keys(extracted).length, 18);

    const skillMdBytes = extracted[`${compiled.slug}/SKILL.md`];
    assert.ok(skillMdBytes, 'Missing root <slug>/SKILL.md in ZIP');
    const skillMd = new TextDecoder().decode(skillMdBytes);
    assert.ok(skillMd.startsWith('---\nname: '));
    assert.ok(skillMd.includes('allowed-tools:'));

    const integrityRaw = new TextDecoder().decode(
      extracted[`${compiled.slug}/INTEGRITY_SHA256.txt`]
    );
    const lines = integrityRaw
      .split('\n')
      .filter((l) => /^[a-f0-9]{64}\s{2}.+$/.test(l));
    assert.equal(lines.length, 17);

    for (const line of lines) {
      const [expectedHash, relPath] = line.split(/\s{2}/);
      const entryBytes = extracted[`${compiled.slug}/${relPath}`];
      assert.ok(entryBytes, `Missing hashed file ${relPath} inside ZIP`);
      const actualHash = await sha256Hex(entryBytes);
      assert.equal(actualHash, expectedHash, `SHA-256 mismatch on ${relPath}`);
    }
  }

  // Sound grammar contract verification on Retro 2.5D (zero_music_sfx)
  const retroCompiled = await compileSkillPack(
    buildRetro25DDemoProject(),
    DEFAULT_STORY_CONFIG,
    templates
  );
  assert.equal(retroCompiled.config.soundGrammar, 'zero_music_sfx');
  assert.equal(retroCompiled.config.audio.allowBackgroundMusic, false);
  assert.equal(retroCompiled.config.audio.bpm, 0);
});

test('evaluateSkillPackPreflight blocks disallowed .sha256/.pyc extensions, bad YAML, and IP leaks', async () => {
  const templates = loadDiskEngineTemplates();
  const compiled = await compileSkillPack(
    buildRicksClipsDemoProject(),
    DEFAULT_STORY_CONFIG,
    templates
  );

  const pollutedFiles = [
    ...compiled.files.map((f) =>
      f.shortName === 'SKILL.md'
        ? { ...f, content: '# Missing YAML frontmatter\nMentions Pixar and Disney' }
        : f
    ),
    {
      path: `${compiled.slug}/bad.sha256`,
      shortName: 'bad.sha256',
      content: 'deadbeef',
      sha256: '0'.repeat(64),
      bytes: 8,
    },
    {
      path: `${compiled.slug}/scripts/__pycache__/engine.cpython-312.pyc`,
      shortName: 'engine.pyc',
      content: 'binary',
      sha256: '0'.repeat(64),
      bytes: 6,
    },
  ];

  const checks = evaluateSkillPackPreflight(
    compiled.slug,
    pollutedFiles,
    compiled.integrityText
  );
  assert.equal(checks.find((c) => c.id === 'yaml-frontmatter')?.passed, false);
  assert.equal(checks.find((c) => c.id === 'mime-allowlist')?.passed, false);
  assert.equal(checks.find((c) => c.id === 'ip-sanitizer')?.passed, false);
});
